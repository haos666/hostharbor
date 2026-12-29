// Payloads are independently parsed by the Core dispatcher for each allowlisted action.
export interface KnowledgeCommand {
  action:
    | 'workspace'
    | 'recall'
    | 'indexStatus'
    | 'indexActivity'
    | 'configureIndex'
    | 'clearIndex'
    | 'rebuildIndex'
    | 'graph'
    | 'health'
    | 'maintenanceState'
    | 'workspaceStamp'
    | 'getDocument'
    | 'saveModule'
    | 'deleteModule'
    | 'saveDocument'
    | 'change'
    | 'versions'
    | 'restoreVersion'
    | 'requests'
    | 'review'
    | 'decide'
  payload?: unknown
}
