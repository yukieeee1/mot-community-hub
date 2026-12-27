import type { Lang } from './locales'

export type Translation = {title: string; body: string; options?: string[]}
export type Translations = Partial<Record<Lang,Translation>>
export type Option = { id: string; label: string; votes: number | null }
export type PollInput = {
  title:string; body:string; lang:Lang; options:string[]; translations:Translations;
  starts_at:string; ends_at:string; max_choices:number; anonymous:boolean; strict:boolean;
  allow_change:boolean; results:'live'|'closed'|'private'; visibility:'listed'|'link'|'admins'
}
export type Poll = Omit<PollInput, 'options'> & {
  id:string; created_at:string; options:Option[]; participants:number;
  status:'draft'|'upcoming'|'active'|'closed'; my_choices:string[]; my_name:string|null;
  // admin details only, only for named polls
  ballots?: { nickname:string; choices:string[] }[]
}
export type NoticeInput = {title:string;body:string;lang:Lang;translations:Translations}
export type Notice = NoticeInput & {id:string;created_at:string}
export type MailInput = {
  category:'leadership'|'rules'|'events'|'conflict'|'strategy'|'future'|'other';
  title:string; body:string; urgency:''|'low'|'normal'|'high'; nickname:string
}
export type Mail = MailInput & {
  id:string; created_at:string; status:'unread'|'review'|'progress'|'resolved'|'archived'; notes:string
}
export type Manager = {id:string;email:string;role:'R5'|'R4'}
export type Log = {id:string;created_at:string; actor:string; action:string; target:string|null}
export interface API {
  list_polls: [undefined,Poll[]]
  get_poll: [{p_id:string},Poll]
  cast_vote: [{p_id:string;p_choices:string[];p_code:string;p_name:string},void]
  list_notices: [undefined,Notice[]]
  send_mail: [{p_data:MailInput},void]
  admin_me: [undefined, Manager]
  admin_polls: [undefined, Poll[]]
  admin_poll: [{p_id:string}, Poll]
  save_poll: [{p_id:string|null;p_data:PollInput},string]
  manage_poll: [{p_id:string;p_action:'publish'|'close'|'extend'|'delete';p_end?:string},void]
  generate_codes: [{p_id:string;p_count:number},string[]]
  admin_mail: [undefined,Mail[]]
  update_mail: [{p_id:string;p_status:Mail['status'];p_notes:string},void]
  save_notice: [{p_id:string|null;p_data:NoticeInput},string]
  delete_notice: [{p_id:string},void]
  admin_team: [undefined, Manager[]]
  set_admin: [{p_email:string;p_grant:boolean},void]
  admin_logs: [undefined,Log[]]
}
