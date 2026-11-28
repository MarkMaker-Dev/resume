export type ResumeType = "master" | "tailored" | "standard";
export type TailoringStatus = "analyzing" | "ready" | "applied" | "failed";
export type RecommendationType =
  | "rewrite"
  | "emphasize"
  | "reorder"
  | "add"
  | "remove"
  | "clarify";
export type RecommendationStatus = "pending" | "accepted" | "rejected" | "edited";
export type PaperSize = "letter" | "a4";

export interface DocumentMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface DocumentSettings {
  paperSize: PaperSize;
  margins: DocumentMargins;
  fontFamily: string;
  baseFontSize: number;
  lineHeight: number;
  templateId: string;
}

export interface ProseMirrorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: ProseMirrorNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  preferences: {
    defaultPaperSize?: PaperSize;
  };
  created_at: string;
  updated_at: string;
}

export interface ResumeRecord {
  id: string;
  user_id: string;
  title: string;
  resume_type: ResumeType;
  parent_resume_id: string | null;
  content_json: ProseMirrorNode;
  plain_text: string;
  document_settings: DocumentSettings;
  is_starred: boolean;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface ResumeSummary {
  id: string;
  title: string;
  resume_type: ResumeType;
  parent_resume_id: string | null;
  parent_title?: string | null;
  is_starred: boolean;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface ResumeVersionRecord {
  id: string;
  resume_id: string;
  version_number: number;
  content_snapshot: ProseMirrorNode;
  document_settings_snapshot: DocumentSettings;
  change_description: string;
  created_at: string;
}

export interface TailoringSessionRecord {
  id: string;
  user_id: string;
  source_resume_id: string | null;
  target_resume_id: string | null;
  job_title: string;
  company_name: string | null;
  job_description: string;
  analysis_result: Record<string, unknown> | null;
  status: TailoringStatus;
  error_message: string | null;
  token_usage: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface AIRecommendationRecord {
  id: string;
  tailoring_session_id: string;
  target_section_id: string | null;
  target_section_type: string;
  recommendation_type: RecommendationType;
  original_content: string;
  suggested_content: string;
  user_edited_content: string | null;
  reason: string;
  related_requirement: string;
  status: RecommendationStatus;
  display_order: number;
  created_at: string;
  updated_at: string;
}
