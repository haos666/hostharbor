import { z } from 'zod'
import type { ServerTag, ServerTags } from './server-tags'
export const assetDocumentSchema = z.object({
  updatedBy:z.string().max(200).optional(),changeReason:z.string().max(200).optional(),
  id: z.string().uuid(), revision: z.number().int().positive(),
  name: z.string().trim().min(1).max(100), markdown: z.string().max(131072).refine(value => new TextEncoder().encode(value).length <= 131072),
  tagIds: z.array(z.string().uuid()).max(20).refine(ids => new Set(ids).size === ids.length),
  createdAt: z.number().int().nonnegative(), updatedAt: z.number().int().nonnegative(),
}).strict()
export const assetSaveSchema = assetDocumentSchema.pick({ name:true, markdown:true, tagIds:true }).extend({id:z.string().uuid().optional(), revision:z.number().int().positive().optional()}).strict()
export const assetListSchema = z.object({query:z.string().trim().max(100).default(''),tagId:z.union([z.string().uuid(),z.literal('untagged')]).optional(),offset:z.number().int().min(0).max(100000).default(0),pageSize:z.union([z.literal(20),z.literal(50),z.literal(100)]).default(20)}).strict()
export const assetReadSchema = z.object({id:z.string().uuid(),cursor:z.number().int().min(0).max(131072).default(0),revision:z.number().int().positive().optional()}).strict().refine(input => input.cursor === 0 || input.revision !== undefined)
export type AssetDocument = z.infer<typeof assetDocumentSchema>
export type AssetSave = z.input<typeof assetSaveSchema>
export type AssetListInput = z.input<typeof assetListSchema>
export interface AssetSummary extends Omit<AssetDocument,'markdown'|'tagIds'> { tags: ServerTag[] }
export interface AssetPage { documents:AssetSummary[]; total:number; offset:number; pageSize:number }
export interface AssetDocumentPage extends Omit<AssetDocument,'markdown'> { markdown:string; tags:ServerTag[]; cursor:number; nextCursor:number|null; complete:boolean }
export interface AssetReadEvent { id:string; profileName:string; createdAt:number; revision:number; cursor:number; characters:number }
export type AssetTags = ServerTags

export const assetWriteDraftSchema=assetSaveSchema.extend({tagIds:assetDocumentSchema.shape.tagIds.default([]),requestKey:z.string().min(1).max(100),reason:z.string().trim().min(1).max(200)}).strict().refine(v=>!!v.id===(v.revision!==undefined))
export const assetWriteToolSchema=assetSaveSchema.partial().extend({requestId:z.string().uuid().optional(),requestKey:z.string().min(1).max(100).optional(),reason:z.string().trim().min(1).max(200).optional()}).strict().superRefine((v,ctx)=>{if(v.requestId?Object.keys(v).length!==1:!assetWriteDraftSchema.safeParse(v).success)ctx.addIssue({code:'custom',message:'Supply a complete draft or only requestId'})})
export type AssetWriteDraft=z.infer<typeof assetWriteDraftSchema>
export type AssetWriteState='awaiting_approval'|'succeeded'|'rejected'|'invalidated'
export interface AssetWriteRequest {id:string;profileId:string;profileName:string;name:string;reason:string;createdAt:number;expiresAt:number;state:AssetWriteState;assetId?:string;revision?:number}
export interface AssetWriteReview {contentAvailable:boolean;request:AssetWriteRequest;before:AssetDocument|null;after:AssetSave;beforeTags:ServerTag[];afterTags:ServerTag[]}
export interface AssetVersion {revision:number;updatedAt:number;updatedBy:string;changeReason:string;document:AssetDocument}
