# SchollyGo App v3 UI

Independent UI project based on [schollygov1](https://github.com/abhimanyutripathy1451-prog/schollygov1), `master` at `be6ecb8`.

## App

- `frontend/schollygov1`: student Vite app (port 3001)

## Setup

Run `npm.cmd ci` in `frontend/schollygov1`. Set `VITE_API_URL` in `frontend/schollygov1/.env.local` to the external API base URL, with no trailing slash. The browser calls this URL directly, so the API must allow requests from the student UI origin.

Run `npm.cmd start` at the project root to launch the student UI. For the Docker image, set `VITE_API_URL` in the root `.env` before running `docker compose up --build`; Vite embeds this value at build time.
