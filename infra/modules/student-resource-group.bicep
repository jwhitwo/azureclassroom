targetScope = 'resourceGroup'

param classroomName string
param student object
param staffActionGroupId string
param budgetAlerts array
param budgetStartDate string
param budgetEndDate string
param allowedLocations array
param allowedResourceTypes array

var contributorRoleDefinitionId = subscriptionResourceId(
  'Microsoft.Authorization/roleDefinitions',
  'b24988ac-6180-42a0-ab88-20f7382dd24c'
)
var allowedLocationsPolicyDefinitionId = tenantResourceId(
  'Microsoft.Authorization/policyDefinitions',
  'e56962a6-4747-49cd-b67b-bf8b01975c4c'
)
var allowedResourceTypesPolicyDefinitionId = tenantResourceId(
  'Microsoft.Authorization/policyDefinitions',
  'a08ec900-254a-4555-9bf5-e42af04b5c5c'
)
var frameworkResourceTypes = [
  'Microsoft.Authorization/policyAssignments'
  'Microsoft.Authorization/roleAssignments'
  'Microsoft.Consumption/budgets'
  'Microsoft.Resources/deployments'
]

resource studentContributorAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(resourceGroup().id, student.principalId, contributorRoleDefinitionId)
  properties: {
    principalId: student.principalId
    principalType: 'User'
    roleDefinitionId: contributorRoleDefinitionId
  }
}

resource allowedLocationsPolicy 'Microsoft.Authorization/policyAssignments@2024-04-01' = {
  name: 'classroom-allowed-locations'
  properties: {
    displayName: 'Azure Classroom: allowed locations'
    description: 'Restricts student deployments to locations selected by classroom staff.'
    enforcementMode: 'Default'
    policyDefinitionId: allowedLocationsPolicyDefinitionId
    parameters: {
      listOfAllowedLocations: {
        value: allowedLocations
      }
    }
    metadata: {
      assignedBy: 'Azure Classroom'
      classroom: classroomName
    }
  }
}

resource allowedResourceTypesPolicy 'Microsoft.Authorization/policyAssignments@2024-04-01' = {
  name: 'classroom-allowed-types'
  properties: {
    displayName: 'Azure Classroom: allowed resource types'
    description: 'Restricts student deployments to resource types selected by classroom staff.'
    enforcementMode: 'Default'
    policyDefinitionId: allowedResourceTypesPolicyDefinitionId
    parameters: {
      listOfResourceTypesAllowed: {
        value: union(allowedResourceTypes, frameworkResourceTypes)
      }
    }
    metadata: {
      assignedBy: 'Azure Classroom'
      classroom: classroomName
    }
  }
}

resource studentBudget 'Microsoft.Consumption/budgets@2023-05-01' = {
  name: 'budget-${student.id}'
  properties: {
    amount: student.budget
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
        contactEmails: [
          student.email
        ]
        contactGroups: alert.notifyStaff
          ? [staffActionGroupId]
          : []
        contactRoles: []
      }
    )
  }
}

output resourceGroupName string = resourceGroup().name
