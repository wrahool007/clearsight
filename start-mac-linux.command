#!/bin/bash
cd "$(dirname "$0")"
echo "Clearsight is starting..."
echo "Open this in your browser:  http://localhost:8000"
echo "Press Ctrl+C here when you are finished."
( sleep 1 && (open http://localhost:8000 2>/dev/null || xdg-open http://localhost:8000 2>/dev/null) ) &
python3 -m http.server 8000
