import asyncio
import marisa_trie
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from database.database import async_session
from database.location_repository import LocationRepository
from database.models import Location


class GeoSearchService:
    def __init__(self, trie_path: str, location_repo: LocationRepository):
        # mmap() maps the file directly from disk without copying into heap RAM
        self.trie = marisa_trie.RecordTrie("<q")
        self.trie.mmap(trie_path)
        self.location_repo = location_repo

    async def autocomplete(
        self, prefix: str, limit: int = 10
    ) -> list[dict]:
        normalized = prefix.strip().lower()
        if not normalized:
            return []

        # iter_items yields (matched_key, (pg_id,)) lazily
        matches = []
        for _, (pg_id,) in self.trie.items(normalized):
            matches.append(pg_id)
            if len(matches) >= limit:
                break

        if not matches:
            return []

        return await self.location_repo.fetch_locations(matches)

        # if db is not None:
        #     return await self._fetch_locations(db, matches)
        #
        # async with async_session() as session:
        #     return await self._fetch_locations(session, matches)

    # async def _fetch_locations(
    #     self, session: AsyncSession, ids: list[int]
    # ) -> list[dict]:
    #     # Fetch full geometry/metadata from PostgreSQL using Primary Key index
    #     stmt = select(
    #         Location.id,
    #         Location.name,
    #         Location.description,
    #         func.ST_Y(Location.geom).label("lat"),
    #         func.ST_X(Location.geom).label("lon"),
    #     ).where(Location.id.in_(ids))
    #
    #     result = await session.execute(stmt)
    #     return [
    #         {
    #             "id": row.id,
    #             "name": row.name,
    #             "description": row.description,
    #             "lat": row.lat,
    #             "lon": row.lon,
    #         }
    #         for row in result.all()
    #     ]


# Example usage
if __name__ == "__main__":
    async def main():
        service = GeoSearchService("places.marisa")
        results = await service.autocomplete("London", limit=5)
        for place in results:
            print(place)

    asyncio.run(main())