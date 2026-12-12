import asyncio
import marisa_trie
from sqlalchemy import func, select

from database.database import async_session
from database.models import Location


async def build_geo_trie(output_path: str = "places.marisa"):
    records: list[tuple[str, tuple[int]]] = []

    # Stream rows in batches to avoid buffering large result sets at once
    async with async_session() as session:
        stmt = (
            select(func.lower(Location.name), Location.id)
            .where(Location.name.is_not(None))
            .execution_options(yield_per=50_000)
        )
        stream = await session.stream(stmt)
        async for name, loc_id in stream:
            records.append((name, (loc_id,)))

    # '<q' packs a 64-bit integer (PostgreSQL BIGINT) per key
    trie = marisa_trie.RecordTrie("<q", records)
    trie.save(output_path)
    print(f"Saved {len(trie)} keys to {output_path}")


if __name__ == "__main__":
    asyncio.run(build_geo_trie())