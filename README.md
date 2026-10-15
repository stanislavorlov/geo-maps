# geo-maps

Implementation of online maps and routing engines using custom data structures, spatial indexing, OpenStreetMap data, and graph algorithms.

[![Python](https://img.shields.io/badge/Python-3.12+-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.140+-009688.svg)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%7C%20PostGIS-336791.svg)](https://postgis.net/)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

---

## 🗺️ Project Overview

**geo-maps** is a self-hosted geospatial routing engine and interactive map service built from the ground up. It implements classic and advanced graph search algorithms (Dijkstra, A*, Bidirectional Dijkstra) over real-world road networks extracted directly from OpenStreetMap (OSM).

Beyond calculating optimal routes, **geo-maps** provides **live algorithm visualization** over WebSockets. Users can watch the algorithm explore the graph in real time on a Leaflet.js map, witnessing node visitations, frontier expansions, and heuristic pruning as they happen.

### ✨ Key Features

- **Multi-Modal Routing Engine**: Computes realistic navigation routes tailored for:
  - 🚗 **Driving**: Obeying one-ways, turn restrictions, motorway hierarchies, and speed limits.
  - 🚲 **Cycling**: Leveraging dedicated cycle tracks/lanes, contraflow bike allowances, and avoiding prohibitive highway classes.
  - 🚶 **Walking**: Bidirectional sidewalk navigation, pedestrian pathways, and living streets.
  - 🚌 **City Transit**: Public transport network alignment.
- **Real-Time Search Visualizer**: Streams graph traversal progress over WebSockets (`/api/ws/find_route`), allowing the frontend to render the search wavefront and visited nodes dynamically.
- **High-Performance Spatial Graph**:
  - In-memory graph adjacency representation for $O(1)$ neighbor traversals.
  - Accelerated nearest-neighbor node lookup using SciPy's `cKDTree` with latitude-cosine projection for Mercator distortion correction.
  - Corridor-bounded subgraph extraction via PostGIS `ST_DWithin` and `ST_MakeLine` to fetch only relevant roads near the path corridor from the database.
- **OSM Data Pipeline**: Custom high-throughput ingestion engine capable of reading `.osm` and `.pbf` files (e.g. Geofabrik extracts), computing segment distances with the Haversine formula, and batch-upserting millions of nodes and edges into PostGIS or serialized JSON graphs.
- **Reverse Geocoding & Prefix Search**: PostGIS GiST index KNN query (`<->` centroid distance operator) for sub-millisecond reverse geocoding, plus prefix Trie data structures for autocomplete address lookups.

---

## 🏗️ System Architecture

The project is structured into modular layers separating presentation, API routing, business domain logic, in-memory graph representation, and spatial persistence:

```mermaid
flowchart TD
    subgraph Client ["Client Layer"]
        UI["Leaflet.js Web Interface"]
        WSClient["WebSocket Client (Live Animation)"]
    end

    subgraph API ["API & Gateway (FastAPI)"]
        PagesRouter["/ (Pages Router)"]
        DirectionsRouter["/api/find_route (REST)"]
        WSRouter["/api/ws/find_route (WebSocket)"]
        GeocodeRouter["/api/reverse-geocode"]
    end

    subgraph Domain ["Routing & Services Layer"]
        Factory["RoutingAlgorithmFactory"]
        SpeedService["SpeedLimitService (Modes & Surface Multipliers)"]
        TimeService["TravelTimeService"]
        Algos["Routing Algorithms\n(Dijkstra / A* / Bidirectional Dijkstra)"]
    end

    subgraph SpatialGraph ["In-Memory Graph & Spatial Index"]
        GraphRep["Graph Adjacency List"]
        KDTree["SciPy cKDTree (Spatial Projection)"]
    end

    subgraph Persistence ["Persistence Layer (PostgreSQL + PostGIS)"]
        PostgresDB[("PostGIS Database\n(locations & roads)")]
        CorridorQuery["Corridor Query: ST_DWithin + ST_MakeLine"]
        KNNQuery["KNN Geocode: <-> Distance Operator"]
    end

    subgraph Ingestion ["Data Ingestion Pipeline"]
        OSMData["Raw OSM / PBF (Geofabrik)"]
        Parser["osm_parser.py (osmiter / streaming)"]
    end

    UI -->|HTTP / HTML| PagesRouter
    UI -->|REST Route Request| DirectionsRouter
    WSClient <-->|Live Stream Traversal| WSRouter
    UI -->|Reverse Geocode| GeocodeRouter

    DirectionsRouter --> Factory
    WSRouter --> Factory
    Factory --> Algos
    Algos --> SpeedService
    Algos --> TimeService

    DirectionsRouter --> CorridorQuery
    WSRouter --> CorridorQuery
    CorridorQuery --> PostgresDB
    PostgresDB --> GraphRep
    GraphRep --> KDTree
    Algos --> GraphRep

    GeocodeRouter --> KNNQuery
    KNNQuery --> PostgresDB

    OSMData --> Parser
    Parser -->|Batch Upsert| PostgresDB
    Parser -->|Optional| JSON["graph.json.gz"]
```

---

## ⚡ Frameworks, Libraries & Languages

| Category | Technologies | Description |
| :--- | :--- | :--- |
| **Language** | Python 3.12+, JavaScript (ES6+), HTML5, CSS3 | Core backend, data pipelines, and responsive frontend UI |
| **Web & API Framework** | [FastAPI](https://fastapi.tiangolo.com/), [Starlette](https://www.starlette.io/), [Uvicorn](https://www.uvicorn.org/) | Async ASGI web framework, REST endpoints, and WebSockets |
| **Validation & Schemas** | [Pydantic v2](https://docs.pydantic.dev/) | Request/response data validation and settings management |
| **Spatial Database** | [PostgreSQL 16](https://www.postgresql.org/) + [PostGIS 3.4](https://postgis.net/) | Geospatial database storing road geometries, node points, and GiST indexes |
| **Database ORM & Driver** | [SQLAlchemy 2.0](https://www.sqlalchemy.org/) (Async), [GeoAlchemy2](https://geoalchemy-2.readthedocs.io/), [asyncpg](https://github.com/MagicStack/asyncpg) | Asynchronous geospatial database access and spatial SQL generation |
| **Spatial Indexing & Math** | [SciPy (`cKDTree`)](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.cKDTree.html), [NumPy](https://numpy.org/), [Shapely](https://shapely.readthedocs.io/) | Fast Euclidean/spherical nearest-neighbor search and geometric operations |
| **OSM Parsing** | [osmiter](https://github.com/qed04/osmiter), `xml.etree.ElementTree` | Fast streaming parser for OpenStreetMap XML and Protocolbuffer (`.pbf`) extracts |
| **Frontend Mapping** | [Leaflet.js](https://leafletjs.com/), OpenStreetMap Tiles | Interactive map rendering, marker selection, and polyline visualization |
| **Packaging & Tooling** | [uv](https://github.com/astral-sh/uv), [Docker](https://www.docker.com/), [pytest](https://docs.pytest.org/) | Fast package management, containerized database, and test suite |

---

## 🧭 Routing Algorithms & Heuristics

The engine implements an extensible factory architecture (`RoutingAlgorithmFactory`) allowing different algorithms to be selected dynamically via request parameters:

1. **Dijkstra's Algorithm (`dijkstra`)**:
   - Computes guaranteed shortest path using a min-heap priority queue (`heapq`).
   - Evaluates road types, dynamic surface penalties (e.g. cobblestone, gravel, mud), and directional access rules.
2. **A\* Search (`astar`)**:
   - Directed heuristic search optimizing exploration towards the target destination.
   - Uses the **Haversine great-circle distance** as an admissible heuristic ($h(n) \le d(n, \text{goal})$), ensuring both optimality and significantly reduced node expansions.
3. **Bidirectional Dijkstra (`bidirectional=true`)**:
   - Simultaneously searches outward from the start node and backward from the target node across reverse-edge adjacency lists.
   - Terminates as soon as the sum of min-keys in both priority queues meets or exceeds the shortest connected distance $\mu$, dramatically shrinking the search area.

### Multi-Modal Physics & Rule Engine

The `SpeedLimitService` inspects OpenStreetMap tags to determine traversal feasibility and travel velocity:
- **Directional Access**: Respects `oneway=yes`, `oneway=-1`, motorways, and roundabouts; permits pedestrian bidirectional traversal and recognizes contraflow cycling infrastructure (`oneway:bicycle=no`, `cycleway=opposite_lane`).
- **Surface Penalties**: Multiplies base speeds by surface coefficients (e.g., $0.6\times$ for cycling on cobblestone/unpaved, $0.4\times$ in mud/sand).
- **Access Restrictions**: Filters based on tags like `access=private`, `motor_vehicle=no`, `bicycle=use_sidepath`, etc.

---

## 📁 Project Structure

```text
geo-maps/
├── app/
│   ├── api/                     # FastAPI routing endpoints
│   │   ├── dependencies.py      # Dependency injection providers
│   │   ├── directions.py        # REST & WebSocket route calculation endpoints
│   │   ├── geocoding.py         # Reverse geocoding & address search endpoints
│   │   └── pages.py             # Root template rendering router
│   ├── database/                # Persistence & PostGIS interaction
│   │   ├── database.py          # SQLAlchemy async engine & session maker
│   │   ├── graph_repository.py  # Corridor-bounded spatial subgraph queries (ST_DWithin)
│   │   ├── location_repository.py # Nearest location lookup using PostGIS KNN (<->)
│   │   └── models.py            # SQLAlchemy models for Road and Location
│   ├── graph/                   # Graph representations & spatial indexes
│   │   ├── graph.py             # In-memory Graph, Node, Edge, and cKDTree spatial index
│   │   ├── graph_factory.py     # Constructs Graph instances from database records
│   │   └── kd_tree.py           # Custom KDTree implementations & utilities
│   ├── models/                  # Pydantic data schemas
│   │   ├── geocode_model.py     # Reverse geocode request/response schemas
│   │   ├── notification_model.py# Real-time search progress notification schema
│   │   └── search_model.py      # Route search request parameters (algo, mode, flags)
│   ├── routing_algorithms/      # Pathfinding algorithm implementations
│   │   ├── abstract_routing.py  # Base routing contract and RouteResult model
│   │   ├── astar_routing.py     # A* search algorithm with Haversine heuristic
│   │   ├── dijkstra_routing.py  # Dijkstra shortest-path algorithm
│   │   ├── bidirectional_dijkstra_routing.py # Bidirectional Dijkstra algorithm
│   │   └── routing_factory.py   # Factory to instantiate algorithms by key
│   ├── search/                  # Search data structures
│   │   └── trie.py              # Prefix Trie for autocomplete address queries
│   ├── services/                # Business services
│   │   ├── geocode_service.py   # Address display formatting
│   │   ├── speed_limit_service.py # Travel mode speeds, road access, surface factors
│   │   └── travel_time_service.py # Time calculations from distance & velocity
│   ├── templates/               # Frontend assets
│   │   ├── css/style.css        # Clean layout & responsive controls styling
│   │   ├── js/main.js           # Leaflet map logic, WebSocket listener, UI state
│   │   └── index.html           # Main user interface template
│   └── main.py                  # FastAPI application entrypoint & lifespan events
├── data/
│   ├── downloaders/             # Automated download scripts (e.g. London OSM PBF)
│   ├── maps_osm_pbf/            # Raw downloaded OSM data (.pbf, .osm)
│   ├── parser/
│   │   └── osm_parser.py        # High-performance OSM parser to PostGIS / JSON
│   └── postgres_data/           # PostGIS container data directory
├── tests/                       # Automated test suite
│   ├── test_api_directions.py   # REST and WebSocket endpoint integration tests
│   ├── test_graph.py            # Graph and cKDTree nearest-node unit tests
│   ├── test_graph_factory.py    # Graph construction tests
│   └── test_routing_algorithms.py # Multi-hop and multi-mode pathfinding tests
├── docker-compose.yml           # PostGIS 16 Docker service configuration
├── requirements.txt             # Python project dependencies
└── README.md                    # Project documentation
```

---

## 🚀 Running the Project

### Prerequisites

Ensure you have [uv](https://github.com/astral-sh/uv) (or Python 3.12+ with virtualenv) installed. If using the database mode, start the PostGIS container with Docker Compose:

```bash
docker compose up -d
```

### Run a service
```bash
uv run fastapi dev
```

The interactive web UI will be accessible at: **`http://localhost:8000`**  
Interactive API docs (Swagger): **`http://localhost:8000/docs`**

### Run tests

```bash
PYTHONPATH=app .venv/bin/pytest -v
```


## Run a parser
```bash
cd geo-maps
PYTHONPATH=. ./.venv/bin/python data/parser/osm_parser.py --mode file --output graph.json
```

To ingest data directly into your running PostgreSQL/PostGIS database:
```bash
PYTHONPATH=. ./.venv/bin/python data/parser/osm_parser.py --mode db --file data/maps_osm_pbf/greater-london-latest.osm.pbf
```

---

## 📡 API Overview

### 1. Calculate Route (REST)
- **Endpoint**: `POST /api/find_route`
- **Payload**:
  ```json
  {
    "from_": { "lat": 51.5074, "lng": -0.1278 },
    "to": { "lat": 51.5007, "lng": -0.1246 },
    "routeType": "astar",
    "travelMode": "driving",
    "bidirectional": false
  }
  ```
- **Response**:
  ```json
  {
    "status": "success",
    "distance": 1420.5,
    "time": 2.85,
    "path": [[51.5074, -0.1278], ...],
    "execution_time": 0.0124,
    "nodes_visited_count": 86
  }
  ```

### 2. Live Route Exploration (WebSocket)
- **Endpoint**: `ws://localhost:8000/api/ws/find_route`
- **Events**:
  - `start`: Initialized search with projected start and target coordinates.
  - `progress`: Emitted during search execution (`node`, `edge`, `nodes_visited_count`, `current_distance`).
  - `result`: Final completed route path and performance statistics.

### 3. Reverse Geocode
- **Endpoint**: `POST /api/reverse-geocode`
- **Payload**: `{"lat": 51.5007, "lng": -0.1246}`
- **Response**: Returns nearest identifiable location, address, and coordinates.