# Security Policy

## Supported versions

Security fixes are currently made against the `main` branch. No release series or guaranteed support window has been announced.

## Reporting a vulnerability

Please do not publish credentials, exploit details, or unpatched vulnerabilities in a public issue.

Use GitHub's private vulnerability reporting for this repository if it is enabled. Otherwise, contact the maintainer through the contact method shown on the GitHub profile and request a private security channel before sending technical details.

Include the affected commit or file, impact, reproduction steps, and any safe proof of concept. Do not access or modify production data, and do not test against the live Samaj AI service without explicit permission.

## Secret handling

Never commit `.env` files, Supabase service-role keys, database passwords, Cloudflare API tokens, Worker authentication tokens, AI provider keys, or production exports. If a secret is exposed, revoke/rotate it at its provider immediately; deleting the file from the latest commit is not sufficient because Git history may retain it.
