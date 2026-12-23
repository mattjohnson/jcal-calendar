# Security

**Report a vulnerability privately** with GitHub's **Security → Report a vulnerability** button on this repository, not in
a public issue. This is a family project, so there's no bounty and no promised response time. Only the latest `main` gets fixes.

Useful to know first: the server has no login by design and listens on `127.0.0.1` only. What protects it, and what
doesn't, is in the README's [Security](README.md#security) section.

## How the code is protected

- No npm dependencies, so there's no package tree to attack.
- GitHub Actions are pinned to full commit hashes, run with a read-only token and have no secrets. Updates wait a
  week after release.
- This repository is a published copy of a private one. There, every change goes through a pull request that passes the tests
  and a scan of the whole history for credentials. Only that repository's publish job can change `main` here.
- Downloads in the installers are pinned to a checksum or a commit, and nothing from the web is piped into a shell. Node.js
  comes from its signed package feed, whose signing key is checked against a checksum.
- On the Pi, the server can write only its own data, and can't use `sudo`.
