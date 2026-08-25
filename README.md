# Azure Classroom

Azure Classroom creates a managed Azure learning environment in a dedicated
subscription. Each student receives a resource group, a budget, and Contributor
access to only that resource group. Faculty and teaching assistants can manage
classroom resources across the subscription.

The framework is designed so faculty edit a small YAML file instead of writing
Azure infrastructure code.

## What it deploys

- One resource group per student
- One staff resource group
- Student Contributor role assignments scoped to individual resource groups
- Subscription-wide resource access for faculty and teaching assistants
- Azure Policy restrictions for allowed regions and resource types
- Per-student and classroom Cost Management budgets with email alerts
- A deployment stack that tracks resources and supports complete teardown

Budgets generate alerts; they are not hard spending limits. Cost data can be
delayed. Azure Policy provides the preventive control by limiting which
resources students can create.

## Quick start

### Prerequisites

- A dedicated, empty Azure subscription used by only one classroom
- Owner access to that subscription
- Faculty, TA, and student accounts in the subscription's Microsoft Entra tenant
- [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli)
- [Node.js 20 or later](https://nodejs.org/)
- Windows PowerShell 5.1 or PowerShell 7

### 1. Create the YAML

Open [`generator/index.html`](generator/index.html) in a browser. Complete the
guided form and download `classroom.yaml`. The generator runs entirely in the
browser and sends no roster information to a server.

Alternatively, copy [`examples/classroom.yaml`](examples/classroom.yaml).
The contract is defined by
[`schema/classroom.schema.json`](schema/classroom.schema.json).

### 2. Validate and preview

```powershell
az login
.\classroom.ps1 validate .\classroom.yaml
.\classroom.ps1 preview .\classroom.yaml
```

Validation is local. Preview resolves every email against Microsoft Entra ID and
runs an Azure what-if operation without changing Azure.

### 3. Deploy

```powershell
.\classroom.ps1 deploy .\classroom.yaml
```

Review the preview before deploying. Running deploy again safely updates the
existing deployment stack.

### 4. Remove the classroom

```powershell
.\classroom.ps1 destroy .\classroom.yaml
```

The command requires the classroom ID as confirmation, then asks the Azure
deployment stack to delete all managed resources and role assignments. To
confirm a scripted teardown explicitly, add `-Yes`.

## Documentation

- [Framework architecture and security](azure-classroom-framework.md)
- [Detailed deployment guide](create-classroom.md)
- [Example classroom YAML](examples/classroom.yaml)

## Repository layout

| Path | Purpose |
| --- | --- |
| `generator/index.html` | Dependency-free classroom YAML generator |
| `schema/classroom.schema.json` | Versioned configuration contract |
| `tools/classroom.mjs` | Validation, identity resolution, preview, and deployment |
| `classroom.ps1` | Faculty-friendly PowerShell entry point |
| `infra/` | Subscription-scoped Bicep and resource-group modules |
| `examples/` | Ready-to-edit classroom example |
