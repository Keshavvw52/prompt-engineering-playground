# Prompt Engineering Playground

A full-stack workspace for experimenting with prompts, prompt-engineering techniques, model parameters, output parsing, prompt comparison, saved prompts, and execution history.

Live app: https://prompt-engineering-playground.vercel.app/

## What It Does

Prompt Engineering Playground gives you a developer-focused interface for testing how different prompt patterns and generation settings affect LLM output. It includes a static frontend served by FastAPI locally, a Python API backend, persistent prompt/history storage, and Groq-powered text generation.

## Features

- Run prompts with optional system prompts
- Try common prompting techniques:
  - Zero-shot
  - Few-shot
  - Chain-of-thought
  - Role-based
  - Output format prompting
  - ReAct-style prompting
- Tune generation parameters:
  - Temperature
  - Max tokens
  - Top-p
  - Frequency penalty
  - Presence penalty
- Use `{{variables}}` inside prompts and resolve them before generation
- View raw, parsed, and rendered output
- Auto-parse or explicitly parse output as JSON, code, lists, or plain text
- Compare two prompts side by side
- Save reusable prompts to a prompt library
- Track prompt execution history with model, tokens, latency, and settings
- Load saved prompts or history entries back into the playground

## Tech Stack

### Frontend

- HTML
- CSS
- Vanilla JavaScript
- Static assets served from `frontend/`

### Backend

- Python
- FastAPI
- SQLAlchemy
- SQLite by default
- Groq chat completions API

### Deployment

- Frontend live URL: Vercel
- Backend config included for Render via `render.yaml`

## Project Structure

```text
.
|-- backend/
|   |-- data/
|   |   `-- templates.json
|   |-- models/
|   |   `-- database.py
|   |-- routes/
|   |   |-- compare.py
|   |   |-- generate.py
|   |   |-- history.py
|   |   `-- prompts.py
|   |-- services/
|   |   |-- llm_service.py
|   |   |-- output_parser.py
|   |   |-- prompt_service.py
|   |   `-- token_counter.py
|   |-- config.py
|   |-- main.py
|   `-- requirements.txt
|-- frontend/
|   |-- assets/
|   |-- css/
|   |-- js/
|   `-- index.html
|-- render.yaml
`-- README.md
```

## Getting Started

### Prerequisites

- Python 3.10+
- A Groq API key

### 1. Clone the Repository

```bash
git clone <your-repository-url>
cd prompt-engineering-playground
```

### 2. Create a Virtual Environment

```bash
python -m venv .venv
```

Activate it:

```bash
# Windows PowerShell
.\.venv\Scripts\Activate.ps1

# macOS/Linux
source .venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r backend/requirements.txt
```

### 4. Configure Environment Variables

Create a `.env` file in the project root:

```env
LLM_PROVIDER=groq
GROQ_API_KEY=your_groq_api_key_here
# Optional. Leave unset to use the first available model from Groq.
# GROQ_MODEL=qwen/qwen3.8-27b
DATABASE_URL=sqlite:///backend/data/playground.db
```

`DATABASE_URL` is optional. If it is not provided, the app uses `backend/data/playground.db`.

### 5. Run the App

```bash
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Open:

```text
http://127.0.0.1:8000
```

The backend API is available under:

```text
http://127.0.0.1:8000/api
```

## Frontend API Configuration

The frontend automatically chooses the API base URL:

- On `localhost` or `127.0.0.1`, it uses `http://127.0.0.1:8000/api`
- In production, it uses `https://prompt-engineering-playground.onrender.com/api`

You can override the API base with a query parameter:

```text
http://127.0.0.1:8000/?apiBase=http://127.0.0.1:8000/api
```

## API Endpoints

### Health Check

```http
GET /api/health
```

Returns backend status and configured provider.

### Generate Output

```http
POST /api/generate
```

Example body:

```json
{
  "system_prompt": "You are a helpful assistant.",
  "user_prompt": "Write a product description for {{product}}.",
  "technique": "role-based",
  "variables": {
    "product": "a mechanical keyboard"
  },
  "temperature": 0.7,
  "max_tokens": 1024,
  "top_p": 0.95,
  "frequency_penalty": 0,
  "presence_penalty": 0,
  "parse_output_type": "auto"
}
```

### Compare Prompts

```http
POST /api/compare
```

Runs two prompt configurations and returns both results.

### Temperature Sweep

```http
POST /api/sweep
```

Runs one prompt across multiple temperature values.

### Saved Prompts

```http
GET    /api/prompts
POST   /api/prompts
PUT    /api/prompts/{prompt_id}
DELETE /api/prompts/{prompt_id}
```

### History

```http
GET    /api/history
DELETE /api/history/{entry_id}
```

## Deployment

This repository includes a Render service definition:

```yaml
services:
  - type: web
    name: prompt-engineering-playground
    env: python
    plan: free
    buildCommand: pip install -r backend/requirements.txt
    startCommand: uvicorn backend.main:app --host 0.0.0.0 --port $PORT
    healthCheckPath: /api/health
    autoDeploy: true
```

For production, configure these environment variables in your hosting provider:

```env
LLM_PROVIDER=groq
GROQ_API_KEY=your_groq_api_key_here
# Optional. Leave unset to use the first available model from Groq.
# GROQ_MODEL=qwen/qwen3.8-27b
DATABASE_URL=your_database_url_if_not_using_sqlite
```

## Notes

- The current backend supports Groq as the active LLM provider.
- Available models are discovered from Groq's `/models` endpoint (`GET /api/models`) and can be picked per run in the UI. If a model is retired, requests fall back to the next available one automatically.
- `OPENAI_API_KEY` and `GEMINI_API_KEY` are present in configuration, but generation currently routes through Groq.
- SQLite is useful for local development. For production persistence, use a managed database and set `DATABASE_URL`.

## License

Add your project license here.
