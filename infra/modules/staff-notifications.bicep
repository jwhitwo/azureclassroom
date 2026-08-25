targetScope = 'resourceGroup'

param classroomName string
param staffEmails array

resource staffActionGroup 'Microsoft.Insights/actionGroups@2023-01-01' = {
  name: 'ag-${classroomName}-staff'
  location: 'global'
  properties: {
    groupShortName: take(replace(classroomName, '-', ''), 12)
    enabled: true
    emailReceivers: [
      for (email, index) in staffEmails: {
        name: 'staff-${index + 1}'
        emailAddress: email
        useCommonAlertSchema: true
      }
    ]
  }
}

output actionGroupId string = staffActionGroup.id

