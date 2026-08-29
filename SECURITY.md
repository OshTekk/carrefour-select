# Security policy

## Reporting a vulnerability

Please do not disclose a security issue in a public issue, pull request or discussion.

If the GitHub repository has **Private vulnerability reporting** enabled, use that channel. Otherwise contact the maintainers privately through the repository owner’s verified contact method and include:

- the affected version or commit;
- clear reproduction steps;
- the expected and observed behavior;
- any minimal proof of concept needed to validate the report;
- the impact you believe the issue has.

Do not include real credentials, personal shopping data or private Carrefour account information in a report.

## Scope

The main security properties of this project are:

- no broad host permissions;
- no remote code or extension-owned network requests;
- no bypass of CAPTCHA, anti-bot controls or access restrictions;
- no execution of page-provided JavaScript as extension code;
- safe handling of dynamic DOM content and user-triggered clipboard writes.

The current stable release is the primary supported version. Fixes may be backported when practical.
