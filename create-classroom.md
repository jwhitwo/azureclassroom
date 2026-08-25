# Create and operate an Azure Classroom

This guide is for the faculty member or administrator who deploys a classroom.
The commands are repeatable: the same YAML is used for validation, preview,
deployment, roster updates, and teardown.

## 1. Prepare the subscription

Use a dedicated, empty subscription for exactly one classroom. The deployment
operator needs Owner access because the framework creates role assignments and
Azure Policy assignments.

Install:

- [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli)
- [Node.js 20 or later](https://nodejs.org/)
- Windows PowerShell 5.1 or PowerShell 7

Confirm every faculty member, TA, and student has a work or school account in
the subscription's Microsoft Entra tenant. Guest accounts must already be
invited. The framework does not create users or invite guests.

Sign in and inspect the available subscriptions:

```powershell
az login
az account list --output table
```

Copy the target subscription ID. The commands always pass this ID explicitly
and do not depend on the Azure CLI's current default subscription.

## 2. Generate `classroom.yaml`

Open [`generator/index.html`](generator/index.html) directly in a browser. It is
a self-contained static page; roster data remains in the browser. Complete its
five sections:

1. Enter a display name, stable classroom ID, and term dates.
2. Paste the subscription ID and choose allowed Azure regions.
3. Enter faculty, TAs, and students.
4. Select a resource profile and review the resulting Azure resource types.
5. Enter the total term budget per student and notification percentages.

Download the file as `classroom.yaml`. Do not commit a real student roster to a
public repository.

The included [`examples/classroom.yaml`](examples/classroom.yaml) is also a
valid starting point.

## 3. Validate locally

From the repository directory:

```powershell
.\classroom.ps1 validate C:\path\to\classroom.yaml
```

The wrapper installs its pinned Node dependencies the first time it runs. Local
validation checks:

- required and unknown fields;
- IDs, email formats, UUID, dates, and numeric ranges;
- duplicate IDs, accounts, and alert percentages;
- that the primary region appears in the allowed-region list;
- that the term end is after the start.

Validation does not connect to Azure.

## 4. Preview Azure changes

```powershell
.\classroom.ps1 preview C:\path\to\classroom.yaml
```

Preview verifies access to the configured subscription, resolves every account
to a Microsoft Entra object ID, and runs an Azure subscription what-if. It also
compares the existing deployment stack with the roster and displays a prominent
warning for student resource groups that the stack will remove. It does not
deploy resources.

Stop and correct the YAML if:

- an account cannot be found;
- the wrong subscription name is displayed;
- resources are shown outside the expected classroom resource groups;
- an unexpected deletion appears;
- the allowed resource profile is incomplete.

Some Azure properties are reported as changed on every what-if because the
service supplies defaults. Azure what-if does not model deployment-stack
unmanage behavior, so the command reports those resource-group deletions
separately. Focus review on resource names, scopes, role assignments, policy
parameters, and every deletion warning.

## 5. Deploy

```powershell
.\classroom.ps1 deploy C:\path\to\classroom.yaml
```

Deployment creates or updates the subscription deployment stack named
`classroom-<classroom-id>`. The stack uses:

- `deleteAll` when a previously managed resource leaves the template;
- no deny settings, so faculty can operate classroom resources normally;
- the same Bicep template and generated parameters used by preview.

After deployment:

1. In Azure Portal, open one student resource group.
2. Confirm its student has Contributor access.
3. Confirm allowed-location and allowed-resource-type policy assignments exist.
4. Confirm the student and subscription budgets show the expected contacts.
5. Test a permitted deployment with a pilot student.

Azure role assignments and policy propagation can take several minutes.

## 6. Change a roster or course profile

Edit the existing YAML rather than creating a second file:

```powershell
.\classroom.ps1 validate C:\path\to\classroom.yaml
.\classroom.ps1 preview C:\path\to\classroom.yaml
.\classroom.ps1 deploy C:\path\to\classroom.yaml
```

Adding a student creates a resource group, policy, role assignment, and budget.
Changing an email updates access. Removing a student or changing a student ID
causes the deployment stack to delete the old managed resource group, including
the student's resources. Export work before approving that preview.

Changing `resources.allowedTypes` can cause existing resources to become
noncompliant, but Azure Policy does not automatically delete them.

## 7. Remove the classroom

Export anything that must be retained, then run:

```powershell
.\classroom.ps1 destroy C:\path\to\classroom.yaml
```

Type the classroom ID exactly when prompted. The deployment stack deletes all
managed classroom resource groups, budgets, policies, and role assignments.
This operation is destructive and cannot be undone.

Automation may bypass the typed confirmation only when explicitly requested:

```powershell
.\classroom.ps1 destroy C:\path\to\classroom.yaml -Yes
```

## Troubleshooting

| Message or symptom | Resolution |
| --- | --- |
| Account was not found | Confirm the exact Microsoft Entra user principal name and tenant |
| Authorization failed | Ask the subscription administrator for Owner access |
| Resource denied by policy | Add every required resource type, preview, and redeploy |
| Region denied by policy | Use an allowed region or add the required region and redeploy |
| Budget missing or delayed | Confirm Cost Management support for the subscription and wait for propagation |
| Student can view but not deploy | Check the policy denial details and service-provider registration |
| Preview proposes deletion | Export required data and verify which YAML ID or roster entry changed |
