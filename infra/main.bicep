targetScope = 'subscription'

@description('Stable identifier used in Azure resource names and tags.')
param classroomName string

@description('Human-readable classroom name.')
param displayName string

@description('Default Azure region for classroom resource groups.')
param location string

@description('Azure regions in which students may deploy resources.')
param allowedLocations array

@description('Azure resource types students may deploy.')
param allowedResourceTypes array

@description('Resolved student records.')
param students array

@description('Microsoft Entra object IDs for faculty.')
param facultyPrincipalIds array

@description('Microsoft Entra object IDs for teaching assistants.')
param teachingAssistantPrincipalIds array

@description('Faculty and TA email addresses that receive selected budget alerts.')
param staffEmails array

@description('Budget alerts applied to every student resource group.')
param budgetAlerts array

@description('Combined budget amount for all students.')
param classroomBudgetAmount int

@description('First day included in each student budget.')
param budgetStartDate string

@description('Last day included in each student budget.')
param budgetEndDate string

var contributorRoleDefinitionId = subscriptionResourceId(
  'Microsoft.Authorization/roleDefinitions',
  'b24988ac-6180-42a0-ab88-20f7382dd24c'
)
var rbacAdministratorRoleDefinitionId = subscriptionResourceId(
  'Microsoft.Authorization/roleDefinitions',
  'f58310d9-a9f6-439a-9e8d-f62e7b41a168'
)
var commonTags = {
  managedBy: 'AzureClassroom'
  classroom: classroomName
  classroomName: displayName
}

resource studentResourceGroups 'Microsoft.Resources/resourceGroups@2024-03-01' = [
  for student in students: {
    name: 'rg-${classroomName}-${student.id}'
    location: location
    tags: union(commonTags, {
      studentId: student.id
      studentEmail: student.email
    })
  }
]

resource staffResourceGroup 'Microsoft.Resources/resourceGroups@2024-03-01' = {
  name: 'rg-${classroomName}-staff'
  location: location
  tags: commonTags
}

module staffNotifications 'modules/staff-notifications.bicep' = {
  name: 'staff-notifications'
  scope: staffResourceGroup
  params: {
    classroomName: classroomName
    staffEmails: staffEmails
  }
}

resource facultyContributorAssignments 'Microsoft.Authorization/roleAssignments@2022-04-01' = [
  for principalId in facultyPrincipalIds: {
    name: guid(subscription().id, principalId, contributorRoleDefinitionId, classroomName)
    properties: {
      principalId: principalId
      principalType: 'User'
      roleDefinitionId: contributorRoleDefinitionId
    }
  }
]

resource facultyRbacAssignments 'Microsoft.Authorization/roleAssignments@2022-04-01' = [
  for principalId in facultyPrincipalIds: {
    name: guid(subscription().id, principalId, rbacAdministratorRoleDefinitionId, classroomName)
    properties: {
      principalId: principalId
      principalType: 'User'
      roleDefinitionId: rbacAdministratorRoleDefinitionId
    }
  }
]

resource teachingAssistantAssignments 'Microsoft.Authorization/roleAssignments@2022-04-01' = [
  for principalId in teachingAssistantPrincipalIds: {
    name: guid(subscription().id, principalId, contributorRoleDefinitionId, classroomName)
    properties: {
      principalId: principalId
      principalType: 'User'
      roleDefinitionId: contributorRoleDefinitionId
    }
  }
]

resource classroomBudget 'Microsoft.Consumption/budgets@2023-05-01' = {
  name: 'budget-${classroomName}'
  properties: {
    amount: classroomBudgetAmount
    category: 'Cost'
    timeGrain: 'Annually'
    timePeriod: {
      startDate: budgetStartDate
      endDate: budgetEndDate
    }
    notifications: toObject(
      budgetAlerts,
      alert => 'threshold-${alert.percent}',
      alert => {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: alert.percent
        thresholdType: 'Actual'
        contactEmails: []
        contactGroups: [
          staffNotifications.outputs.actionGroupId
        ]
        contactRoles: []
      }
    )
  }
}

module studentConfiguration 'modules/student-resource-group.bicep' = [
  for (student, index) in students: {
    name: 'configure-${student.id}'
    scope: studentResourceGroups[index]
    params: {
      classroomName: classroomName
      student: student
      staffActionGroupId: staffNotifications.outputs.actionGroupId
      budgetAlerts: budgetAlerts
      budgetStartDate: budgetStartDate
      budgetEndDate: budgetEndDate
      allowedLocations: allowedLocations
      allowedResourceTypes: allowedResourceTypes
    }
  }
]

output studentResourceGroups array = [
  for (student, index) in students: {
    studentId: student.id
    name: studentResourceGroups[index].name
  }
]
output staffResourceGroup string = staffResourceGroup.name
