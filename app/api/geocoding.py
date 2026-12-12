import logging
from fastapi import APIRouter, Depends
from database.location_repository import LocationRepository
from models.geocode_model import ReverseGeocodeRequest
from models.search_model import SearchRequest
from api.dependencies import get_location_repository, get_search_service
from search.search_service import GeoSearchService
from services.geocode_service import GeocodeService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["geocoding"])


@router.post("/search")
async def search(
    request: SearchRequest,
    search_service: GeoSearchService = Depends(get_search_service),
):
    logger.info(f"Searching for: {request.query}")
    raw_results = await search_service.autocomplete(request.query)
    results = [
        {
            "id": loc_id,
            "name": name,
            "description": description,
            "address": name or description or f"Unnamed location (ID: {loc_id})",
            "lat": lat,
            "lng": lon,
        }
        for loc_id, name, description, lat, lon in raw_results
    ]

    return {
        "status": "success",
        "query": request.query,
        "results": results,
    }


@router.post("/reverse-geocode")
async def reverse_geocode(
    request: ReverseGeocodeRequest,
    repository: LocationRepository = Depends(get_location_repository)
):
    lat, lng = request.lat, request.lng
    logger.info(f"Quering geocode position: {request}")

    location = await repository.get(lat, lng)
    display_data = GeocodeService.get_location_display_data(location)

    logger.debug(f"Address: {display_data['address']}")

    return {
        "status": "success",
        "lat": lat,
        "lng": lng,
        "address": display_data["address"],
        "location": {
            "id": display_data["id"],
            "name": display_data["name"],
        }
    }
