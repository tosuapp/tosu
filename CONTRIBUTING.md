# Contributing to tosu

Thank you for your interest in contributing to tosu! We welcome contributions of all kinds, including bug reports, feature requests, documentation improvements, and code submissions.

All contributions happen through GitHub Pull Requests.

## Development Setup

To build and run tosu locally, you need the following tools installed on your system:

* **Node.js**: 24.14 or newer, below 25 (see `engines` in `package.json`).
* **pnpm**: the package manager used by the monorepo workspace (`packageManager` in `package.json`).
* **C++ Build Tools**: such as Visual Studio Build Tools (Windows) or build-essential (Linux), required by node-gyp to compile the `tsprocess` native addon.

### Project Setup

1. Clone the repository:
   ```bash
   git clone https://github.com/tosuapp/tosu.git
   cd tosu
   ```

2. Install dependencies (this also builds the native `tsprocess` C++ addon):
   ```bash
   pnpm install
   ```

### Running in Development

Start tosu in development mode with hot-reloading:
```bash
pnpm run watch
```
This compiles the packages and runs the main server. The software polls for a running osu! or osu!lazer process and attaches to it automatically.

Standard mode (without hot-reloading):
```bash
pnpm run start
```

### Running Specific Files

To develop or test specific components, use the sub-package ts runner:
```bash
pnpm --filter tosu run ts:run <file-path>
```

### Compilation

You can compile a single self-contained binary. Build output is placed in `packages/tosu/dist/`.

* **Windows**:
  ```bash
  pnpm build:win
  ```

* **Linux**:
  ```bash
  pnpm build:linux
  ```

## Development Workflow

1. **Fork & Clone**: Fork the repository on GitHub and clone your fork locally.
2. **Branching**: Create a new feature branch from the `master` branch.
3. **Commit**: Make your changes and commit them following our commit standards.
4. **Linting**: Ensure your code meets style and format rules.
5. **Submit**: Open a Pull Request against the `master` branch of the main repository.

## Coding & Style Standards

Before submitting, please make sure your code compiles and passes our linter checks:
* To run code formatting automatically:
  ```bash
  pnpm run prettier:fix
  ```
* To run the ESLint rules checker:
  ```bash
  pnpm run lint:fix
  ```

All custom code, variable names, documentation, and comments must be written in English. Ensure your logic remains readable, descriptive, and clean.

## Git & Commit Standards

### Conventional Commits
We use Conventional Commits to automate versioning and changelogs. All commit titles must begin with an appropriate prefix:
* `feat:` for new features.
* `fix:` for bug fixes.
* `refactor:` for code cleanups or restructurings.
* `chore:` for build system updates, dependencies, or configuration changes.

Do not include co-authoring footers in your commits. Keep commit descriptions short and to the point.

### Pull Requests
When submitting a Pull Request, please fill out the PR description with the following sections:
1. **What**: What the PR changes.
2. **Why**: The problem it solves, or the reason for the change.
3. **Verification**: Outline how you tested the changes (what game version, config, etc.).
4. **AI Declaration**: Declare if you used generative AI tools to assist in writing the code (specify the company, model, and version).

## Generative AI Policy

We welcome the use of AI tools to assist in your workflow (such as refactoring or generating helper functions), provided that you remain in control of your code.

> [!WARNING]
> Any submission that appears to be mostly AI-generated boilerplate will be rejected.
> We do not condone "vibe-coding" (generating code without understanding it) just for the sake of submitting.

You must fully understand how your code works and be prepared to explain specific segments of your submission if asked by maintainers during the PR review.

## Bug Reports

Report bugs by opening an issue on GitHub. A great bug report includes:
* A quick summary of the behavior.
* Detailed steps to reproduce.
* What you expected to happen versus what actually happened.
* Relevant environment details (OS version, game client version, log outputs).

## Licensing

By submitting a Pull Request to this repository, you agree that your contributions will be licensed under the project's [GNU Lesser General Public License v3.0](https://choosealicense.com/licenses/lgpl-3.0/).