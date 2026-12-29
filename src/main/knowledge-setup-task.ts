import { msg } from '../shared/i18n'

// The destination agent resolves the project. Never interpolate local workspace or access data.
export function knowledgeSetupTask(moduleId?:string): string {
  if(moduleId)return msg('maintenance.task',{moduleId})
  return [
    msg('knowledge.task.intro'),
    msg('knowledge.task.resolve'),
    msg('knowledge.task.initialize'),
    msg('knowledge.task.configure'),
    [
      '<!-- hostharbor-memory:start -->',
      msg('knowledge.task.rules'),
      '<!-- hostharbor-memory:end -->',
    ].join('\n'),
    msg('knowledge.task.verify'),
  ].join('\n\n')
}
