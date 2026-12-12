var map = L.map('map', { zoomControl: false }).setView([51.505, -0.09], 13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);

// Default zoom control sits top-left, which collides with the search panel.
L.control.zoom({ position: 'topright' }).addTo(map);

var popup = L.popup();
var currentRouteLine = null;
var explorationLayer = L.layerGroup().addTo(map);

let activeInputId = 'from-input';
let currentSearchRouteType = 'dijkstra';
let currentSearchBidirectional = false;
let routeSocket = null;
let isSearching = false;

function setActiveInput(inputId) {
    activeInputId = inputId;
    document.querySelectorAll('.map-pick-btn').forEach(b => {
        if (b.getAttribute('data-target') === inputId) {
            b.classList.add('active');
        } else {
            b.classList.remove('active');
        }
    });
}

// Setup map pick buttons
document.querySelectorAll('.map-pick-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        setActiveInput(btn.getAttribute('data-target'));
        document.getElementById(activeInputId).focus();
    });
});

function getWebSocketUrl(path) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}${path}`;
}

function initRouteWebSocket() {
    if (routeSocket && (routeSocket.readyState === WebSocket.OPEN || routeSocket.readyState === WebSocket.CONNECTING)) {
        return routeSocket;
    }

    try {
        const wsUrl = getWebSocketUrl('/api/ws/find_route');
        routeSocket = new WebSocket(wsUrl);

        routeSocket.onopen = () => {
            console.log("WebSocket route search connection established");
        };

        routeSocket.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                handleWebSocketMessage(data);
            } catch (err) {
                console.error("Error parsing WebSocket message:", err);
            }
        };

        routeSocket.onerror = (err) => {
            console.warn("Route WebSocket error:", err);
        };

        routeSocket.onclose = () => {
            console.log("Route WebSocket connection closed.");
            routeSocket = null;
        };
    } catch (e) {
        console.warn("Could not initialize WebSocket:", e);
        routeSocket = null;
    }

    return routeSocket;
}

// Initialize WebSocket connection early
initRouteWebSocket();

function formatAlgorithmName(routeType, isBidirectional) {
    const base = routeType === 'astar' ? 'A* search' : 'Dijkstra';
    return isBidirectional ? `Bi-${base}` : base;
}

function handleWebSocketMessage(data) {
    if (data.type === 'start') {
        const statsPanel = document.getElementById('route-stats');
        if (statsPanel) {
            statsPanel.style.display = 'block';
            const algoBadge = document.getElementById('stat-algo-badge');
            if (algoBadge) {
                const isBi = data.bidirectional !== undefined ? data.bidirectional : currentSearchBidirectional;
                algoBadge.textContent = formatAlgorithmName(data.routeType, isBi);
            }
            document.getElementById('stat-visited-nodes').textContent = '0';
            document.getElementById('stat-exec-time').textContent = 'Searching...';
            document.getElementById('stat-distance').textContent = '-';
            document.getElementById('stat-time').textContent = '-';
        }
    } else if (data.type === 'progress') {
        // Render explored edge or node in real-time
        if (data.edge && data.edge.length === 2) {
            L.polyline(data.edge, {
                color: '#ff7043',
                weight: 3,
                opacity: 0.6,
                interactive: false
            }).addTo(explorationLayer);
        } else if (data.node) {
            L.circleMarker(data.node, {
                radius: 3,
                color: '#ff7043',
                fillColor: '#ffa726',
                fillOpacity: 0.7,
                weight: 1,
                interactive: false
            }).addTo(explorationLayer);
        }

        if (data.nodes_visited_count !== undefined) {
            const visitedEl = document.getElementById('stat-visited-nodes');
            if (visitedEl) {
                visitedEl.textContent = `${data.nodes_visited_count}`;
            }
        }
    } else if (data.type === 'result') {
        isSearching = false;
        if (data.status === 'success' && data.path && data.path.length > 0) {
            renderRouteResult(data, currentSearchRouteType, currentSearchBidirectional);
        } else {
            explorationLayer.clearLayers();
            const statsPanel = document.getElementById('route-stats');
            if (statsPanel) statsPanel.style.display = 'none';
            alert(data.message || "No route found between the selected points.");
        }
    }
}

function renderRouteResult(data, routeType, isBidirectional = currentSearchBidirectional) {
    // Clear temporary exploration visualization
    explorationLayer.clearLayers();

    // Clear previous route line if exists
    if (currentRouteLine) {
        map.removeLayer(currentRouteLine);
    }

    currentRouteLine = L.polyline(data.path, {
        color: '#1a73e8',
        weight: 5,
        opacity: 0.85,
        routeName: "Route"
    })
        .bindTooltip(`${data.distance >= 1000 ? (data.distance / 1000).toFixed(1) + ' km' : data.distance.toFixed(0) + ' m'}`, {
            permanent: true,
            direction: 'center'
        })
        .addTo(map);

    map.fitBounds(currentRouteLine.getBounds(), { padding: [40, 40] });

    // Display statistics
    const statsPanel = document.getElementById('route-stats');
    if (statsPanel) {
        statsPanel.style.display = 'block';

        // Update Algorithm Badge
        const algoBadge = document.getElementById('stat-algo-badge');
        if (algoBadge) {
            algoBadge.textContent = formatAlgorithmName(routeType, isBidirectional);
        }

        // Distance formatting
        const distanceStr = data.distance >= 1000
            ? `${(data.distance / 1000).toFixed(2)} km`
            : `${data.distance.toFixed(0)} m`;
        document.getElementById('stat-distance').textContent = distanceStr;

        // Est. time formatting
        const timeStr = data.time >= 60
            ? `${Math.floor(data.time / 60)}h ${(data.time % 60).toFixed(0)}m`
            : `${data.time.toFixed(1)} min`;
        document.getElementById('stat-time').textContent = timeStr;

        // Visited nodes
        const visitedCount = data.nodes_visited_count ?? data.visited_nodes ?? 0;
        document.getElementById('stat-visited-nodes').textContent = `${visitedCount}`;

        // Execution time
        let execTimeStr = '0 ms';
        if (data.execution_time !== undefined) {
            const ms = data.execution_time * 1000;
            execTimeStr = ms < 1 ? `${ms.toFixed(2)} ms` : `${ms.toFixed(1)} ms`;
        }
        document.getElementById('stat-exec-time').textContent = execTimeStr;
    }
}

async function searchRouteHttpFallback(requestPayload, routeType) {
    try {
        const response = await fetch(`/api/find_route`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestPayload)
        });

        if (response.ok) {
            const data = await response.json();
            if (data.status === "success" && data.path && data.path.length > 0) {
                renderRouteResult(data, routeType);
            } else {
                const statsPanel = document.getElementById('route-stats');
                if (statsPanel) statsPanel.style.display = 'none';
                alert(data.message || "No route found between the selected points.");
            }
        } else {
            alert("Error finding route.");
        }
    } catch (error) {
        console.error("Error finding route via HTTP fallback:", error);
        alert("Error finding route.");
    } finally {
        isSearching = false;
    }
}

async function searchRoute() {
    const fromInput = document.getElementById('from-input');
    const toInput = document.getElementById('to-input');
    const routeType = document.querySelector('input[name="route-type"]:checked').value;
    const travelMode = document.querySelector('input[name="travel-mode"]:checked').value;
    const bidirectional = document.getElementById('meta-bidirectional').checked;

    const fromLat = fromInput.dataset.lat;
    const fromLng = fromInput.dataset.lng;
    const toLat = toInput.dataset.lat;
    const toLng = toInput.dataset.lng;

    if (!fromLat || !fromLng || !toLat || !toLng) {
        alert("Please select both starting and destination points on the map.");
        return;
    }

    currentSearchRouteType = routeType;
    currentSearchBidirectional = bidirectional;
    isSearching = true;

    // Reset previous search layers
    if (currentRouteLine) {
        map.removeLayer(currentRouteLine);
        currentRouteLine = null;
    }
    explorationLayer.clearLayers();

    const requestPayload = {
        from_: { lat: parseFloat(fromLat), lng: parseFloat(fromLng) },
        to: { lat: parseFloat(toLat), lng: parseFloat(toLng) },
        routeType: routeType,
        travelMode: travelMode,
        bidirectional: bidirectional
    };

    // Attempt to use WebSocket for real-time observation
    const ws = initRouteWebSocket();
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(requestPayload));
    } else if (ws && ws.readyState === WebSocket.CONNECTING) {
        // Wait for connection to open then send
        ws.addEventListener('open', () => {
            ws.send(JSON.stringify(requestPayload));
        }, { once: true });
    } else {
        // Fallback to HTTP POST
        await searchRouteHttpFallback(requestPayload, routeType);
    }
}

// Update active input when focused
document.getElementById('from-input').addEventListener('focus', () => setActiveInput('from-input'));
document.getElementById('to-input').addEventListener('focus', () => setActiveInput('to-input'));
document.getElementById('find-route-btn').addEventListener('click', () => searchRoute());

// Handle map clicks (Reverse Geocoding)
async function onMapClick(e) {
    popup
        .setLatLng(e.latlng)
        .setContent("Loading address for " + e.latlng.toString() + "...")
        .openOn(map);

    try {
        const response = await fetch(`/api/reverse-geocode`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lat: e.latlng.lat, lng: e.latlng.lng })
        });
        const data = await response.json();

        const activeInput = document.getElementById(activeInputId);
        activeInput.value = data.address;
        activeInput.dataset.lat = e.latlng.lat;
        activeInput.dataset.lng = e.latlng.lng;
        activeInput.focus();

        popup.setContent(`<strong>Address:</strong> ${data.address}<br><em>(Stub API response)</em>`);
    } catch (error) {
        popup.setContent("Error fetching address API.");
        console.error("Reverse geocoding error:", error);
    }
}
map.on('click', onMapClick);

// Handle search input typing (Search/Forward Geocoding)
const SEARCH_DEBOUNCE_MS = 500;
const MIN_SEARCH_LENGTH = 2;
const searchStateByInput = new WeakMap();

function getSearchState(input) {
    let state = searchStateByInput.get(input);
    if (!state) {
        state = { timeoutId: null, abortController: null, lastQuery: '' };
        searchStateByInput.set(input, state);
    }
    return state;
}

function handleSearchInput(e) {
    const input = e.target;
    const query = input.value.trim();
    const state = getSearchState(input);

    clearTimeout(state.timeoutId);
    if (state.abortController) {
        state.abortController.abort();
        state.abortController = null;
    }

    if (query.length < MIN_SEARCH_LENGTH) {
        state.lastQuery = '';
        return;
    }

    if (query === state.lastQuery) {
        return;
    }

    state.timeoutId = setTimeout(async () => {
        const controller = new AbortController();
        state.abortController = controller;
        state.lastQuery = query;

        console.log(`Searching for: ${query}`);
        try {
            const response = await fetch(`/api/search`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query }),
                signal: controller.signal
            });
            if (!response.ok) {
                throw new Error(`Search failed with status ${response.status}`);
            }
            const data = await response.json();
            console.log("Search API response:", data);
            if (data.results && data.results.length > 0) {
                const firstResult = data.results[0];
                L.marker([firstResult.lat, firstResult.lng]).addTo(map)
                    .bindPopup(`Search Result: ${firstResult.name}`).openPopup();
                map.setView([firstResult.lat, firstResult.lng], 13);

                input.dataset.lat = firstResult.lat;
                input.dataset.lng = firstResult.lng;
                input.value = firstResult.address;
                state.lastQuery = firstResult.address.trim();
            }
        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error("Search error:", error);
            }
        } finally {
            if (state.abortController === controller) {
                state.abortController = null;
            }
        }
    }, SEARCH_DEBOUNCE_MS);
}

document.getElementById('from-input').addEventListener('input', handleSearchInput);
document.getElementById('to-input').addEventListener('input', handleSearchInput);
