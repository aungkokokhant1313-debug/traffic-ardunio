# 3D Traffic Simulation — Adaptive Signal Testbed

A realistic browser-based 3D four-way intersection built with **Three.js**, **JavaScript**, and **Vite**, designed specifically to test a real AI-based adaptive traffic light system (smartphone camera + Python + YOLO + virtual/physical Arduino).

> **Note:** This simulation intentionally contains **no fake AI detection**. Real object detection is handled externally by your Python + YOLO pipeline.

---

## Features

- **Four-Way Urban Intersection (N, S, E, W)** with 4-lane asphalt roads, stop bars, directional lane arrows, raised sidewalks, trees, street lamps, and 4 zebra crossings.
- **Detailed Procedural 3D Vehicles**: Sedans, SUVs, City Buses, Cargo Trucks, Motorcycles with helmeted riders, Ambulances (with flashing lightbars & roof red cross), and Police Cars (with flashing lightbars & livery) — all with rotating wheels and responsive brake lights.
- **Articulated 3D Human Pedestrians**: Realistic walking animations, curb waiting behavior, crosswalk safety checks, and vehicle-to-pedestrian yielding.
- **Functional Traffic Lights & Collision Prevention**: Mast-arm Red/Yellow/Green traffic signals at all 4 approaches with overhead-readable status indicators, smooth stop-line braking, car-following headway, and intersection conflict yielding.
- **Urban Landmarks**: City Hospital (NW, with helipad and signage), Police Station (NE), Modern Glass Office Tower & Retail Plaza (SW), and Mixed-Use Residential Complex & Corner Park (SE).
- **Camera Testing Controls**: Default fixed **Overhead AI** view, **3D Isometric** & **Street Angle** presets, interactive mouse orbit/zoom/pan, precision Zoom/Rotation/Tilt sliders, and **Fullscreen Camera-Testing Mode** (`F`) that hides all dashboard elements.
- **Per-Direction Density & Manual Controls**: Independent vehicle and pedestrian density sliders for North, South, East, and West; Start / Pause / Reset controls; Auto Cycle vs Manual per-signal controls.
- **Arduino / Python WebSocket Interface**: Built-in WebSocket client ready to receive live traffic light commands from your external Python/Arduino bridge.

---

## Beginner-Friendly Guide: How to Run the Simulation

### 1. Prerequisites
Make sure **Node.js** (version 18 or higher) is installed on your computer.
- Download from [https://nodejs.org/](https://nodejs.org/) (choose the **LTS** version).

### 2. Install Dependencies (First Time Only)
1. Open **Command Prompt** or **PowerShell** (or the VS Code terminal).
2. Navigate to the project folder:
   ```bash
   cd d:\arduino
   ```
3. Install Three.js and Vite:
   ```bash
   npm install
   ```

### 3. Start the Simulation
Run the development server:
```bash
npm run dev
```
Vite will print a local URL (usually `http://localhost:5173`) and automatically open it in your browser.

### 4. Running It Again Later
Whenever you want to run the simulation again, you only need:
```bash
cd d:\arduino
npm run dev
```
To stop the server, press `Ctrl + C` in the terminal window.

---

## Testing with a Smartphone Camera & YOLO

1. Open the simulation in Chrome or Edge.
2. Click **Overhead AI** under **Camera View** (this is also the default view) and adjust **Zoom Distance** until all four approach queues fill the frame clearly.
3. Adjust **Vehicle** and **Pedestrian** density sliders for North, South, East, and West to create imbalanced or heavy traffic scenarios.
4. Click **Camera Mode** (or press **`F`**) to enter **Fullscreen Camera-Testing Mode**, hiding the entire sidebar and HUD for a clean unobstructed view.
5. Point your smartphone camera at the screen to stream frames to your Python + YOLO script.
6. Press **`F`** or **`Esc`** at any time to return to the dashboard.

### Keyboard Shortcuts
| Key | Action |
|---|---|
| `Space` | Start / Pause simulation |
| `R` | Reset simulation |
| `F` | Toggle Fullscreen Camera-Testing Mode |
| `Esc` | Exit Camera-Testing Mode |

---

## WebSocket Protocol (Future Python / Arduino Integration)

In the sidebar's **Arduino WebSocket** panel, enter your WebSocket server URL (default `ws://localhost:8765`) and click **Connect**.

Your Python script (connected to your YOLO detector and virtual/real Arduino) can send any of the following JSON messages to control the simulation's traffic lights in real time:

### Update All Signals at Once (Recommended)
```json
{
  "signals": {
    "north": "green",
    "south": "green",
    "east": "red",
    "west": "red"
  }
}
```

### Update a Single Direction
```json
{ "direction": "north", "state": "yellow" }
```

### Switch Phase Preset or Mode
```json
{ "phase": "NS_GREEN" }
```
```json
{ "phase": "EW_GREEN" }
```
```json
{ "phase": "ALL_RED" }
```
```json
{ "mode": "auto" }
```

### Playback Control
```json
{ "command": "pause" }
```
(Supports `"start"`, `"pause"`, `"reset"`.)

### Compact Plain-Text Format (Optional for Serial Bridges)
```text
N:GREEN,S:GREEN,E:RED,W:RED
```

### Minimal Python WebSocket Server Example (`pip install websockets`)
```python
import asyncio
import json
import websockets

async def handler(websocket):
    # Example: Set North-South green, East-West red
    cmd = {
        "signals": {
            "north": "green",
            "south": "green",
            "east": "red",
            "west": "red"
        }
    }
    await websocket.send(json.dumps(cmd))
    async for msg in websocket:
        print("Sim ack:", msg)

async def main():
    async with websockets.serve(handler, "localhost", 8765):
        await asyncio.Future()

asyncio.run(main())
```
