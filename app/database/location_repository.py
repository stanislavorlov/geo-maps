from sqlalchemy.ext.asyncio.session import AsyncSession
from sqlalchemy import func, select
from .models import Location

class LocationRepository:

    def __init__(self, db: AsyncSession):
        self.db = db

    async def get(self, lat: float, lng: float) -> Location | None:
        # Note: PostGIS expects longitude (X) before latitude (Y)
        point = f"SRID=4326;POINT({lng} {lat})"
        
        # Create a query to find the nearest location.
        # The distance_centroid method in GeoAlchemy2 uses the PostGIS `<->` operator,
        # which is highly optimized for nearest-neighbor searches using the GiST index.
        query = (
            select(Location)
            .order_by(Location.geom.distance_centroid(point))
            .limit(1)
        )
        
        result = await self.db.execute(query)
        return result.scalars().first()

    async def fetch_locations(self, ids: list[int]) -> list[Location]:
        # Fetch full geometry/metadata from PostgresSQL using Primary Key index
        stmt = select(
            Location.id,
            Location.name,
            Location.description,
            func.ST_Y(Location.geom).label("lat"),
            func.ST_X(Location.geom).label("lon"),
        ).where(Location.id.in_(ids))

        result = await self.db.execute(stmt)
        return result.all()

        # return [
        #     {
        #         "id": row.id,
        #         "name": row.name,
        #         "description": row.description,
        #         "lat": row.lat,
        #         "lon": row.lon,
        #     }
        #     for row in result.all()
        # ]