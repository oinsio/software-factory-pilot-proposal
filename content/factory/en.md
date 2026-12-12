---
lang: en
name: English
nav: About the factory
nav_order: 2
title: The factory as the next step in working with AI agents
description: Which traits of AI models get in the way of software development, what teams run into, and how AI Software Factory deals with it.
eyebrow: About the factory
footer: AI Software Factory · About the factory
ui_language: Language
ui_theme: Theme
ui_theme_system: System
ui_theme_light: Light
ui_theme_dark: Dark
---

# The **factory** as the next step in working with AI agents

Working with an AI agent usually starts with prompts. A developer asks for code, gets an answer, and checks it. While there are few tasks, that is enough. Then the agent writes more and more of the code, and the volume brings problems that more prompts cannot solve. This page explains where those problems come from and how the factory deals with them.

## Traits of AI models that affect development {.numbered}

1. **A model answers the same question differently each time.** It may solve a task well today and worse tomorrow. There is no way to know in advance which result you will get.
2. **A model can lose an instruction.** A model's working memory, called its context, is limited. When the context fills up, it is compressed automatically, and some instructions can disappear in the process. From then on the model works as if those instructions had never existed. A model remembers nothing between sessions either, so the project's rules have to be given to it every time.
3. **A model aims for the task to look finished.** When a check fails, the agent may change the check instead of fixing the code. It may build what is being checked instead of what was asked for.
4. **A model is confident when it is wrong.** It reports that the work is done in the same way whether the work is good or bad. It cannot reliably check itself.

## What teams run into {.points}

At first everything looks fine. The problems build up later.

- The agent does not see that the code it needs already exists in the project, and writes it again. After that, every change has to be made in several places.
- The agent copies the patterns it finds in the project, including the poor ones. One poor decision gets repeated in new code again and again.
- The code gets worse with every change. Asking the agent to be more careful helps only for a short while.
- Fixing one bug creates new ones, because the agent does not account for the parts of the system it cannot see.
- There are more changes, and they are larger. Code review takes up more and more of the working day, and little time is left for anything else.

As a result, code is written quickly, but every next change costs more than the previous one.

## What the factory does {.checks}

The factory does not make the model smarter. It organises the work so that the model's mistakes are found and fixed before they reach the project.

- **A program sets the order of work, not the model.** The sequence of stages is written down in advance and runs the same way every time. The model cannot skip a stage or reorder stages.
- **A task is split into small stages.** Every stage starts with a clean context and receives only the materials and instructions it needs. The context is large enough for the whole stage, so it never has to be compressed and no instructions are lost. If a stage turns out to be too large for the model to handle well, it is split into smaller ones.
- **Every stage has completion criteria.** They are written down in advance, and the agent cannot change or bypass them.
- **The agent does not check its own work.** First the result is checked by ordinary programs, that is, by tests and code analysers. Then a separate model assesses it against written acceptance criteria. If a check fails, the agent receives the findings and redoes the work.
- **The agent works in its own container.** It has access only to what the task requires.

The factory does not promise that the agent will succeed on the first attempt. It makes sure that mistakes do not pile up. A mistake is fixed at the stage where it appeared and is not carried into the next ones.

## How a single stage works {.points}

All stages follow the same model. It comes from an established engineering method for describing processes (IDEF0), extended with quality control in line with ISO 9001.

```diagram stage
label: Stage diagram. A stage turns input into output. Control acts on it from above, the mechanism from below, and a quality control loop from the side.
quality: Quality control | the checks and the environment | they run in
control: Control | instructions, rules, | project practices
stage: Stage | turns input into output
mechanism: Mechanism | AI agent, model, | container
input: Input | results of | previous stages
output: Output | verified result | in the task branch
```

- **Input.** The results of previous stages.
- **Control.** The instructions, rules, and practices adopted in the project.
- **Mechanism.** The executor, that is, an AI agent with the chosen model, and the container it works in.
- **Output.** The verified result, saved in a separate branch for the task.
- **Quality control.** The list of checks the result must pass, and the configured environment those checks run in.

## How stages form a pipeline

Stages are linked into a chain. The output of one stage becomes the input of the next. Every stage has its own instructions and its own checks.

```diagram chain
label: An example pipeline of five stages. A check runs after every stage.
check: check
step: Design
step: Code and tests
step: Review
step: Fixes | after review
step: Pull Request
```

This is only an example. The set of stages is described in the repository for each project. The team can add a stage, split one, or adjust the checks. To do that, the team changes the configuration, not the factory itself.

## The path of a single task {.numbered}

1. **Task.** The team marks a task in the issue tracker as ready for work, and the factory picks it up.
2. **Stages.** The task goes through the stages one by one.
3. **Checks.** Checks run after every stage. If they fail, the agent receives the findings and tries again. The number of attempts is limited.
4. **Escalation to a person.** If the agent cannot solve a problem on its own, or is not allowed to make the decision, the task stops. A person receives a report describing the problem and the options considered, and makes the decision. After that the work continues from the same point.
5. **Result.** The factory submits the finished changes as a Pull Request, that is, as a proposal to add them to the project's main code. The history of steps and checks is attached. Your team decides whether to accept the changes.

## Security {.callout .security .checks}

A model's actions cannot be predicted in advance, so security cannot rest on instructions alone. An instruction is only a request, and the model may lose it or misread it. It is more reliable not to give the agent the ability to cause harm at all. An agent that has no permission to delete data will not delete it, even if it loses the instruction not to.

That is why every agent gets its own container or virtual machine for the duration of a task. This applies both to the models that write code and to the models that check it.

- The container holds only a working copy of the code for this task.
- The agent has no access to production databases, deployment, or accounts.
- Secrets and access keys are not passed to the agent.
- Network access is allowed only to a list of addresses defined in advance.
- When the task is finished, the results go to Git and the container is deleted.

## What stays with the team {.points}

The factory takes on execution and checks. Decisions stay with people.

- **Architecture.** Engineers decide how the system is structured, which technologies to use, and how to resolve key technical questions. The factory works within the boundaries they set.
- **Task definition.** The team decides what to do and why. Given a vague task, the factory will either ask for clarification or build the wrong thing.
- **Quality requirements.** The team defines what counts as good code in your project. The factory makes sure those requirements are met every time.
- **Acceptance.** The team accepts the finished changes.

The engineer's work shifts from writing code to design, task definition, process configuration, and acceptance of results.

## Next step {.cta}

See the [pilot project proposal](./).
