# Contributing to ClipRewards Studio

Thanks for contributing to **ClipRewards Studio** (built by [AutomateUnit](https://automateunit.com))!

## Local Development

```bash
npm install
pip install -r worker/requirements.txt
cp .env.example .env.local
npm run dev
```

## Running Tests

```bash
npm test
python -m unittest worker/test_worker.py
npm run build
```

## Pull Request Guidelines

- Keep PRs focused on a single feature or bugfix.
- Add or update unit tests in `tests/` (TypeScript) or `worker/test_worker.py` (Python).
- Ensure `npm run build` passes cleanly with zero TypeScript or lint errors.
