# Security & Responsible Data Disclosure Policy (`SECURITY.md`)

## Scope

**Prakriti Nepal · Nepal Open Observatory** is a zero-backend static web application hosted on GitHub Pages with Python 3.12 stdlib GitHub Actions data-sync scripts. Security and safety cover four critical areas:

1. **Client-Side XSS & Script Safety**: All external API payloads (Open-Meteo, BIPAD, GBIF, iNaturalist, NASA COOLR) and user-supplied inputs must be escaped via `escapeHtml()` before DOM insertion.
2. **Secret & Credential Hygiene**: API keys (e.g., OpenAQ v3 `X-API-Key`, eBird v2 `X-eBirdApiToken`, Xeno-canto v3 API key, NASA FIRMS `MAP_KEY`) must **NEVER** be committed to git or placed in client-side JavaScript. If used in custom forks, store them exclusively in GitHub Actions Encrypted Secrets.
3. **Endangered Wildlife Coordinate Protection**: Accidental publication of precise GPS coordinates for poaching-sensitive species (Greater One-Horned Rhinoceros, Bengal Tiger, Snow Leopard, Red Panda, Chinese Pangolin, Himalayan Musk Deer) is treated as an **urgent data-safety incident**.
4. **Supply-Chain & GitHub Actions Integrity**: Workflows enforce least-privilege `permissions:` blocks and validate every automated snapshot with `scripts/validate.py` prior to commit or Pages deployment.

## Reporting a Vulnerability or Sensitive Wildlife Exposure

- **Do NOT open a public GitHub Issue** for security vulnerabilities, exposed credentials, or sensitive endangered-species coordinates.
- Use GitHub's **Private Vulnerability Reporting** feature (`Security → Advisories → Report a vulnerability`) on this repository.
- Include the affected file path, URL/line number, reproduction steps (or coordinate redaction request), and severity assessment.
- Maintainers aim to acknowledge reports within **72 hours** and redact exposed sensitive wildlife coordinates or credentials immediately.

## Hazard & Emergency Disclaimer

This observatory is an open-science research and educational resource and is **not** a certified emergency-alert system. For life-threatening monsoon floods, landslides, or wildfires in Nepal, immediately contact the national disaster hotline **1234** (toll-free), **Nepal Police 100**, or official **DHM (`hydrology.gov.np`)** channels.
