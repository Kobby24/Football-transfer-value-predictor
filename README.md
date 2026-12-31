# Pitchworth

Type a footballer's name and see his predicted market value, how it compares with Transfermarkt's
figure, and why the model chose it. Then change his stats and watch the prediction move.

One Python backend (FastAPI, SQLite, scikit-learn) serves the API and the React frontend.

## Set up

You need **Python 3.13** and **Node.js 22.12 or newer**. Run these from the project folder.

```bash
python3.13 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r backend/requirements-dev.txt
npm ci --prefix frontend
python -m backend.import_data
```

The import checks the model against the player file before it saves anything.

## Run

| | Command | Address |
|---|---|---|
| Development, with live reload | `python -m backend.run dev` | http://localhost:5173 |
| Production build, one port | `python -m backend.run prod` | http://localhost:8000 |

For production, `--port 9000` changes the port and `--host 0.0.0.0` lets other devices connect.
Interactive API documentation is at `/docs` on port 8000.

### Docker

```bash
docker build -t pitchworth .
docker run --rm -p 8000:8000 pitchworth
```

The image holds its own copy of the data. If you have already fetched photos, `data/app.db` is
copied in and they are kept.

## Player photos (optional)

```bash
python -m backend.fetch_photos
```

This looks for freely licensed photos on Wikimedia Commons for the 200 most valuable players not
checked yet, matching them by Transfermarkt ID. Run it again to continue with the next 200, or use
`--limit 1000`. `--retry-none` looks again at players who had no photo last time. Set
`PHOTO_CONTACT` to an email or web address and it is sent to Wikimedia in the User-Agent, which
they ask of anyone making many requests.

The photo links and credits are stored in `data/app.db`, which is committed so that a hosted copy
has them too. After fetching more, commit and push that file and redeploy.

New photos appear without a restart. Without photos the app shows each player's initials.

## Update the data

1. Replace `data/transfer_value_model.joblib` and `data/player_features.csv` with the new pair.
   They must come from the same run.
2. Check the scikit-learn version. This prints it:

   ```bash
   python -c "import joblib; print(joblib.load('data/transfer_value_model.joblib')['sklearn_version'])"
   ```

   If it differs from the pin in `backend/requirements.txt`, change the pin and run
   `pip install -r backend/requirements-dev.txt` again. The app refuses to start on a mismatch.
3. Run `python -m backend.import_data`. Saved photos are kept. If the model and the player file
   don't agree within 0.1%, it stops and leaves the old data in place.
4. Restart the app, or rebuild the Docker image.

Then read "Where to be careful" on the About page (`frontend/src/pages/About.tsx`). It describes
how the model treats stars in the June 2026 data, and a new model may behave differently.

> **Only load a model file you made or fully trust.** Opening a joblib file can run any code
> hidden inside it.

## Tests

```bash
python -m pytest
```

```bash
cd frontend
npx playwright install chromium   # first time only
npm run e2e
```

Run the browser tests with the virtual environment active. They build the app and start it on port
8123.

## Where things are

```
backend/   main.py (API), model.py (predictions and explanations), import_data.py,
           fetch_photos.py, run.py, tests/
frontend/  React app in src/, browser tests in e2e/
data/      the two supplied files and the generated app.db
```
