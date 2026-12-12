---
lang: en
name: English
nav: Pilot proposal
nav_order: 1
title: AI Software Factory Pilot
description: AI Software Factory implementation pilot — which engineering tasks can be safely delegated to AI agents.
eyebrow: Proposal · pilot
footer: AI Software Factory · Pilot proposal
ui_language: Language
ui_theme: Theme
ui_theme_system: System
ui_theme_light: Light
ui_theme_dark: Dark
---

# **AI Software Factory** Implementation Pilot

**Objective**  
Validate on a real project which software engineering tasks can be safely delegated to AI agents, and measure the impact on delivery speed, quality, and cost.

New to the factory? Start with [how it works and what problems it solves](factory.html).

## Proposed format {.callout}

A focused pilot on **one repository** and **one agreed task category**. Examples include test creation, small bug fixes, routine changes, or selected technical-debt tasks.

## What we will set up {.checks}

- Connect the factory to the selected Git repository and, where needed, the issue tracker.
- Configure isolated execution for AI coding agents.
- Define task intake rules, permissions, and execution limits.
- Add automated quality gates, such as tests, linters, and available CI checks.
- Configure the agent to prepare Pull Requests with change summaries and check results.
- Keep final review and merge decisions with your engineering team.

## Pilot approach {.steps}

1. **Discovery:** select the use case, repository, tools, and security requirements.
2. **Setup:** integrate the factory and configure the workflow and quality gates.
3. **Validation:** run an agreed set of real tasks and review the outcomes.
4. **Readout:** compare results with the current workflow and recommend next steps.

## Deliverables {.cards}

- A working pilot workflow from task intake to Pull Request.
- Configured execution environment and automated checks.
- Configuration and operational documentation.
- An outcome report with recommendations on what to scale, improve, or keep outside automation for now.

## How success will be measured {.metrics}

We will agree on a baseline and success criteria before the pilot starts. Metrics may include:

- issue-to-PR lead time,
- the share of PRs that pass checks and are accepted by the team,
- rework cycles,
- execution cost,
- engineer time spent supervising the result.

Target values will be set after reviewing the project; no fixed productivity uplift is assumed in advance.

## Security and human control {.callout .security}

We will use only client-approved models and services, least-privilege access, and an isolated execution environment. Agents will not receive production deployment access or access to secrets unless explicitly approved. The agent prepares code changes and Pull Requests; **your team retains control over review, merge, and release.**

## Next step {.cta}

Schedule a short technical discovery session to select a suitable use case and assess the scope, timeline, and pilot fee. We will then provide an agreed implementation plan.

[Get in touch about the pilot](contact:)
