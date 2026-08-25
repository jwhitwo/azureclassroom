# Azure Classroom framework

## Goals

Azure Classroom provides students access to selected Azure services without
requiring faculty to design IAM, policy, budgets, or infrastructure templates.
It favors a dedicated subscription, simple configuration, least privilege for
students, and a reviewable deployment.

**One classroom must use one dedicated subscription.** Subscription-level
staff roles and the classroom budget intentionally cover the entire
subscription.

The framework is infrastructure as code:

1. Faculty create a versioned YAML configuration.
2. The command validates its structure and classroom-specific rules.
3. The preview resolves Microsoft Entra identities and runs Azure what-if.
4. Bicep deploys resources through a subscription deployment stack.
5. The same configuration updates or removes the classroom.

## Architecture

```text
classroom.yaml
     |
     v
schema + semantic validation
     |
     v
Microsoft Entra identity resolution
     |
     +------> Azure what-if preview
     |
     v
subscription deployment stack
     |
     +-- subscription roles and classroom budget
     +-- staff resource group
     +-- student resource group (one per student)
           +-- student role assignment
           +-- allowed-locations policy
           +-- allowed-resource-types policy
           +-- student budget and notifications
```

Deployment stacks track the resources created by the framework. If a student is
removed from YAML, deployment with `action-on-unmanage=deleteAll` removes that
student's managed resource group. The destroy command deletes all resources and
assignments tracked by the stack.

## Identity and access

| Persona | Scope | Azure roles | Purpose |
| --- | --- | --- | --- |
| Deployment operator | Subscription | Owner | Deploy Bicep, policy, budgets, and role assignments |
| Faculty | Subscription | Contributor + Role Based Access Control Administrator | Manage resources and classroom access |
| Teaching assistant | Subscription | Contributor | Manage resources without granting access |
| Student | Their resource group | Contributor | Create and manage permitted resources |

Faculty access is intentionally powerful because faculty own the classroom
subscription. Use a dedicated subscription, require multifactor authentication,
and keep the faculty list small. TAs cannot change role assignments by default.
Students cannot grant access because Contributor excludes
`Microsoft.Authorization/roleAssignments/write`.

The current schema accepts Microsoft Entra user email addresses. Accounts,
including guests, must already exist in the tenant. Resolution checks the user
principal name, primary email, and alternate emails. Preview fails before
deployment if an account cannot be resolved unambiguously.

## Resource controls

Each student resource group receives two built-in Azure Policy assignments:

- **Allowed locations** denies deployments outside configured regions.
- **Allowed resource types** denies resource types outside the course list.

The framework automatically includes its own deployment, policy, role
assignment, and budget resource types. Azure permissions still prevent students
from managing IAM.

Resource-type controls do not restrict SKUs, quantities, network exposure, or
data exfiltration. An Azure administrator should review a new course profile,
especially profiles containing virtual machines, public IP addresses, managed
databases, GPU services, or globally replicated services. More restrictive
institutional policies can be assigned at the subscription or management-group
scope without changing this framework.

## Cost management

`cost.perStudentBudget` is the total expected spend for one student during the
term. A student can optionally override it with `students[].budget`. The
classroom budget is calculated as the sum of all student budgets.

The framework creates annual-grain budgets bounded to the first and last months
of a term of at most 366 days. Every configured threshold notifies the student;
thresholds marked for staff also notify a staff action group containing faculty
and TAs. The classroom-level budget sends all thresholds to that action group.

Azure budgets:

- report actual cost after Azure processes usage;
- can notify after spending has already passed a threshold;
- do not stop, suspend, or delete resources;
- use the subscription's billing currency (the YAML currency is documentation).

Prevent unexpected costs with restrictive resource types, institutional policy,
quota management, and regular review—not budget alerts alone.

## YAML contract

The versioned contract is
[`schema/classroom.schema.json`](schema/classroom.schema.json). It rejects
unknown fields so misspellings cannot silently change behavior.

| Section | Faculty supplies |
| --- | --- |
| `metadata` | Stable ID and display name |
| `azure` | Subscription ID, primary region, and allowed regions |
| `term` | First and last class dates |
| `staff` | Faculty and TA email addresses |
| `students` | Stable student ID, email, and optional budget override |
| `resources` | Allowed Azure resource types |
| `cost` | Currency label, default student budget, and alert percentages |

Student and classroom IDs become Azure resource names. Keep IDs stable after
deployment. Changing an ID creates a new resource group and makes the old one
unmanaged; the deployment stack then removes the old group.

## Lifecycle

### Before the term

1. Obtain a dedicated subscription and Owner access.
2. Confirm all roster accounts exist in Microsoft Entra ID.
3. Generate YAML, validate it, and have an Azure administrator review the
   resource profile.
4. Run preview and deploy.
5. Ask one test student to confirm access before deploying coursework.

### During the term

- Add or remove roster entries, preview, and redeploy.
- Preview every policy or resource-profile change.
- Review Cost Management and Policy Compliance regularly.
- Remove public or expensive resources that are not part of the course.

Removing a student from YAML and deploying deletes that student's managed
resource group. Export required work before making the change.

### End of term

1. Export student work that must be retained.
2. Run destroy and type the classroom ID when prompted.
3. Confirm the deployment stack and classroom resource groups are gone.
4. Close or repurpose the dedicated subscription according to institutional
   policy.

## Known boundaries

- This is a deployable framework, not a hosted managed service.
- It does not create Microsoft Entra users or manage guest invitations.
- It does not provide a real-time hard spending cap.
- It does not automatically select low-cost SKUs.
- It does not preserve resources removed from the deployment stack.
- Azure region and service availability still depend on the subscription.
