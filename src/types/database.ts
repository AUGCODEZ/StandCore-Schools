export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole =
  | 'student'
  | 'teacher'
  | 'administrator'
  | 'principal'
  | 'counsellor'
  | 'super_admin';

export type AccountStatus = 'pending' | 'active' | 'suspended' | 'inactive';

export type EnrollmentStatus =
  | 'active'
  | 'promoted'
  | 'transferred'
  | 'withdrawn'
  | 'graduated';

export type GrievanceCategory =
  | 'bullying_harassment'
  | 'school_facilities'
  | 'teacher_related'
  | 'general_complaints'
  | 'academic_concerns'
  | 'unfair_treatment'
  | 'transport_safety'
  | 'suggestions_improvements';

export type GrievanceStatus =
  | 'submitted'
  | 'in_progress'
  | 'resolved'
  | 'invalid_closed';

export type FeedbackCategory =
  | 'bug_report'
  | 'feature_request'
  | 'ui_improvement'
  | 'general_feedback';

export type FeedbackStatus =
  | 'open'
  | 'under_review'
  | 'planned'
  | 'in_progress'
  | 'resolved';

export type FeedbackPriority = 'low' | 'medium' | 'high' | 'critical';

export type SchoolStatus = 'pilot' | 'active' | 'suspended';

export type AnnouncementCategory = 'Academic' | 'Operations' | 'Student Life';

export type PollStatus = 'active' | 'closed';

export type SupportSessionStatus = 'scheduled' | 'completed' | 'cancelled';

export type AnalyticsEventType =
  | 'page_view'
  | 'session_start'
  | 'community_thread_created'
  | 'community_reply_created'
  | 'support_toggled'
  | 'relay_ai_interaction'
  | 'grievance_submitted'
  | 'signup_completed'
  | 'login_completed'
  | 'guest_demo_session';

export type AnalyticsDeviceType = 'desktop' | 'mobile' | 'tablet';

export type AnalyticsTimeframeDays = 1 | 7 | 30;

export interface PlatformDailyTrafficPoint {
  date: string;
  visitor_sessions: number;
  page_views: number;
}

export interface PlatformDeviceBreakdownItem {
  device_type: AnalyticsDeviceType;
  sessions: number;
}

export interface PlatformRouteBreakdownItem {
  route_path: string;
  views: number;
}

export interface PlatformInsightsSummary {
  days_back: AnalyticsTimeframeDays;
  unique_visitor_sessions: number;
  total_page_views: number;
  onboarded_schools: number;
  active_schools: number;
  community_activity: number;
  relay_ai_interactions?: number;
  relay_ai_views?: number;
  grievance_submissions?: number;
  successful_signups?: number;
  successful_logins?: number;
  returning_sessions?: number;
  guest_demo_sessions?: number;
  daily_traffic: PlatformDailyTrafficPoint[];
  device_breakdown: PlatformDeviceBreakdownItem[];
  route_breakdown: PlatformRouteBreakdownItem[];
}

export interface PlatformSchoolActivityRow {
  school_id: string;
  school_code: string;
  school_name: string;
  status: SchoolStatus;
  active_sessions: number;
  threads_count: number;
  replies_count: number;
  last_active_at: string | null;
}

export interface PlatformRecentAnalyticsEvent {
  id: string;
  school_code: string | null;
  school_name: string;
  route_path: string;
  event_type: AnalyticsEventType;
  device_type: AnalyticsDeviceType;
  created_at: string;
}

export interface PlatformSchoolActivityPayload {
  days_back: AnalyticsTimeframeDays;
  schools: PlatformSchoolActivityRow[];
  recent_events: PlatformRecentAnalyticsEvent[];
}

export interface SchoolInvitePreview {
  code: string;
  school_id: string;
  school_code: string;
  school_name: string;
  label: string;
  grade_level: string | null;
  section: string | null;
}

export interface RedeemInviteResult {
  school_id: string;
  school_code: string;
  label: string;
  grade_level: string | null;
  section: string | null;
}

export type Database = {
  public: {
    Tables: {
      schools: {
        Row: {
          id: string;
          name: string;
          school_code: string;
          logo_url: string | null;
          preferred_language: string;
          status: SchoolStatus;
          pilot_ends_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          school_code: string;
          logo_url?: string | null;
          preferred_language?: string;
          status?: SchoolStatus;
          pilot_ends_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          school_code?: string;
          logo_url?: string | null;
          preferred_language?: string;
          status?: SchoolStatus;
          pilot_ends_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          school_id: string | null;
          school_user_id: string | null;
          full_name: string;
          email: string;
          role: UserRole;
          account_status: AccountStatus;
          can_access_grievances: boolean;
          is_super_admin: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          school_id?: string | null;
          school_user_id?: string | null;
          full_name?: string;
          email?: string;
          role?: UserRole;
          account_status?: AccountStatus;
          can_access_grievances?: boolean;
          is_super_admin?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          school_id?: string | null;
          school_user_id?: string | null;
          full_name?: string;
          email?: string;
          role?: UserRole;
          account_status?: AccountStatus;
          can_access_grievances?: boolean;
          is_super_admin?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      academic_years: {
        Row: {
          id: string;
          school_id: string;
          year_name: string;
          start_date: string;
          end_date: string;
          is_active: boolean;
        };
        Insert: {
          id?: string;
          school_id: string;
          year_name: string;
          start_date: string;
          end_date: string;
          is_active?: boolean;
        };
        Update: {
          id?: string;
          school_id?: string;
          year_name?: string;
          start_date?: string;
          end_date?: string;
          is_active?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'academic_years_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      student_enrollments: {
        Row: {
          id: string;
          school_id: string;
          student_id: string;
          academic_year_id: string;
          class_name: string;
          section: string;
          roll_number: string;
          enrollment_status: EnrollmentStatus;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          student_id: string;
          academic_year_id: string;
          class_name: string;
          section?: string;
          roll_number: string;
          enrollment_status?: EnrollmentStatus;
          created_at?: string;
        };
        Update: {
          id?: string;
          school_id?: string;
          student_id?: string;
          academic_year_id?: string;
          class_name?: string;
          section?: string;
          roll_number?: string;
          enrollment_status?: EnrollmentStatus;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'student_enrollments_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'student_enrollments_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'student_enrollments_academic_year_id_fkey';
            columns: ['academic_year_id'];
            isOneToOne: false;
            referencedRelation: 'academic_years';
            referencedColumns: ['id'];
          },
        ];
      };
      grievances: {
        Row: {
          id: string;
          school_id: string;
          academic_year_id: string | null;
          tracking_code: string;
          reporter_id: string | null;
          reporter_hash: string;
          is_anonymous: boolean;
          is_sensitive: boolean;
          category: GrievanceCategory;
          title: string;
          description: string;
          status: GrievanceStatus;
          assigned_to: string | null;
          duplicate_of: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          academic_year_id?: string | null;
          tracking_code: string;
          reporter_id?: string | null;
          reporter_hash: string;
          is_anonymous?: boolean;
          is_sensitive?: boolean;
          category: GrievanceCategory;
          title: string;
          description: string;
          status?: GrievanceStatus;
          assigned_to?: string | null;
          duplicate_of?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: GrievanceStatus;
          assigned_to?: string | null;
          duplicate_of?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'grievances_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'grievances_academic_year_id_fkey';
            columns: ['academic_year_id'];
            isOneToOne: false;
            referencedRelation: 'academic_years';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'grievances_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'grievances_assigned_to_fkey';
            columns: ['assigned_to'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      grievance_history: {
        Row: {
          id: string;
          grievance_id: string;
          changed_by: string | null;
          old_status: GrievanceStatus | null;
          new_status: GrievanceStatus;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          grievance_id: string;
          changed_by?: string | null;
          old_status?: GrievanceStatus | null;
          new_status: GrievanceStatus;
          note?: string | null;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'grievance_history_grievance_id_fkey';
            columns: ['grievance_id'];
            isOneToOne: false;
            referencedRelation: 'grievances';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'grievance_history_changed_by_fkey';
            columns: ['changed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      app_feedback: {
        Row: {
          id: string;
          tracking_code: string;
          user_id: string;
          school_id: string | null;
          submitter_role: string;
          category: FeedbackCategory;
          title: string;
          description: string;
          rating: number | null;
          status: FeedbackStatus;
          priority: FeedbackPriority;
          upvote_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tracking_code?: string;
          user_id?: string;
          school_id?: string | null;
          submitter_role?: string;
          category: FeedbackCategory;
          title: string;
          description: string;
          rating?: number | null;
          status?: FeedbackStatus;
          priority?: FeedbackPriority;
          upvote_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: FeedbackStatus;
          priority?: FeedbackPriority;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'app_feedback_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'app_feedback_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      feedback_replies: {
        Row: {
          id: string;
          feedback_id: string;
          responder_id: string;
          body: string;
          is_official: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          feedback_id: string;
          responder_id: string;
          body: string;
          is_official?: boolean;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'feedback_replies_feedback_id_fkey';
            columns: ['feedback_id'];
            isOneToOne: false;
            referencedRelation: 'app_feedback';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'feedback_replies_responder_id_fkey';
            columns: ['responder_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      feedback_votes: {
        Row: {
          id: string;
          feedback_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          feedback_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'feedback_votes_feedback_id_fkey';
            columns: ['feedback_id'];
            isOneToOne: false;
            referencedRelation: 'app_feedback';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'feedback_votes_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      feedback_attachments: {
        Row: {
          id: string;
          feedback_id: string;
          uploader_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          feedback_id: string;
          uploader_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'feedback_attachments_feedback_id_fkey';
            columns: ['feedback_id'];
            isOneToOne: false;
            referencedRelation: 'app_feedback';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'feedback_attachments_uploader_id_fkey';
            columns: ['uploader_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      community_channels: {
        Row: {
          id: string;
          school_id: string;
          slug: string;
          name: string;
          description: string | null;
          category: string;
          is_read_only: boolean;
          slow_mode_seconds: number;
          position_index: number;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          slug: string;
          name: string;
          description?: string | null;
          category?: string;
          is_read_only?: boolean;
          slow_mode_seconds?: number;
          position_index?: number;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          slug?: string;
          name?: string;
          description?: string | null;
          category?: string;
          is_read_only?: boolean;
          slow_mode_seconds?: number;
          position_index?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'community_channels_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      community_threads: {
        Row: {
          id: string;
          school_id: string;
          channel_id: string;
          author_id: string;
          author_name: string;
          author_school_user_id: string;
          author_role: UserRole;
          title: string;
          body: string;
          is_pinned: boolean;
          is_locked: boolean;
          is_hidden: boolean;
          support_count: number;
          reply_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          channel_id: string;
          author_id: string;
          author_name: string;
          author_school_user_id: string;
          author_role: UserRole;
          title: string;
          body: string;
          is_pinned?: boolean;
          is_locked?: boolean;
          is_hidden?: boolean;
          support_count?: number;
          reply_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          title?: string;
          body?: string;
          is_pinned?: boolean;
          is_locked?: boolean;
          is_hidden?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'community_threads_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'community_threads_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'community_channels';
            referencedColumns: ['id'];
          },
        ];
      };
      community_thread_supports: {
        Row: {
          thread_id: string;
          user_id: string;
          school_id: string;
          created_at: string;
        };
        Insert: {
          thread_id: string;
          user_id: string;
          school_id: string;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'community_thread_supports_thread_id_fkey';
            columns: ['thread_id'];
            isOneToOne: false;
            referencedRelation: 'community_threads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'community_thread_supports_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      community_replies: {
        Row: {
          id: string;
          thread_id: string;
          school_id: string;
          author_id: string;
          author_name: string;
          author_school_user_id: string;
          author_role: UserRole;
          body: string;
          is_hidden: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          thread_id: string;
          school_id: string;
          author_id: string;
          author_name: string;
          author_school_user_id: string;
          author_role: UserRole;
          body: string;
          is_hidden?: boolean;
          created_at?: string;
        };
        Update: {
          body?: string;
          is_hidden?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'community_replies_thread_id_fkey';
            columns: ['thread_id'];
            isOneToOne: false;
            referencedRelation: 'community_threads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'community_replies_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      announcements: {
        Row: {
          id: string;
          school_id: string;
          author_id: string;
          author_name: string;
          author_school_user_id: string;
          author_role: UserRole;
          category: AnnouncementCategory;
          title: string;
          body: string;
          is_pinned: boolean;
          read_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          author_id: string;
          author_name: string;
          author_school_user_id: string;
          author_role: UserRole;
          category: AnnouncementCategory;
          title: string;
          body: string;
          is_pinned?: boolean;
          read_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          category?: AnnouncementCategory;
          title?: string;
          body?: string;
          is_pinned?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      announcement_reads: {
        Row: {
          announcement_id: string;
          user_id: string;
          school_id: string;
          created_at: string;
        };
        Insert: {
          announcement_id: string;
          user_id: string;
          school_id: string;
          created_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      polls: {
        Row: {
          id: string;
          school_id: string;
          author_id: string;
          author_name: string;
          author_role: UserRole;
          question: string;
          description: string | null;
          status: PollStatus;
          closes_at: string | null;
          total_votes: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          author_id: string;
          author_name: string;
          author_role: UserRole;
          question: string;
          description?: string | null;
          status?: PollStatus;
          closes_at?: string | null;
          total_votes?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          question?: string;
          description?: string | null;
          status?: PollStatus;
          closes_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      poll_options: {
        Row: {
          id: string;
          poll_id: string;
          school_id: string;
          option_text: string;
          position_index: number;
          vote_count: number;
        };
        Insert: {
          id?: string;
          poll_id: string;
          school_id: string;
          option_text: string;
          position_index?: number;
          vote_count?: number;
        };
        Update: {
          option_text?: string;
          position_index?: number;
        };
        Relationships: [];
      };
      poll_votes: {
        Row: {
          poll_id: string;
          user_id: string;
          option_id: string;
          school_id: string;
          created_at: string;
        };
        Insert: {
          poll_id: string;
          user_id: string;
          option_id: string;
          school_id: string;
          created_at?: string;
        };
        Update: {
          option_id: string;
        };
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          school_id: string;
          academic_year_id: string | null;
          author_id: string;
          author_name: string;
          title: string;
          description: string | null;
          location: string;
          starts_at: string;
          ends_at: string | null;
          rsvp_count: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          academic_year_id?: string | null;
          author_id: string;
          author_name: string;
          title: string;
          description?: string | null;
          location?: string;
          starts_at: string;
          ends_at?: string | null;
          rsvp_count?: number;
          created_at?: string;
        };
        Update: {
          title?: string;
          description?: string | null;
          location?: string;
          starts_at?: string;
          ends_at?: string | null;
        };
        Relationships: [];
      };
      event_rsvps: {
        Row: {
          event_id: string;
          user_id: string;
          school_id: string;
          created_at: string;
        };
        Insert: {
          event_id: string;
          user_id: string;
          school_id: string;
          created_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      support_sessions: {
        Row: {
          id: string;
          school_id: string;
          counsellor_id: string;
          counsellor_name: string;
          student_label: string;
          topic: string;
          notes: string;
          scheduled_for: string;
          status: SupportSessionStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          counsellor_id: string;
          counsellor_name?: string;
          student_label?: string;
          topic: string;
          notes?: string;
          scheduled_for: string;
          status?: SupportSessionStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          student_label?: string;
          topic?: string;
          notes?: string;
          scheduled_for?: string;
          status?: SupportSessionStatus;
          updated_at?: string;
        };
        Relationships: [];
      };
      site_analytics_events: {
        Row: {
          id: string;
          session_hash: string;
          school_id: string | null;
          user_role: string | null;
          route_path: string;
          event_type: AnalyticsEventType;
          device_type: AnalyticsDeviceType;
          is_returning: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_hash: string;
          school_id?: string | null;
          user_role?: string | null;
          route_path: string;
          event_type: AnalyticsEventType;
          device_type: AnalyticsDeviceType;
          is_returning?: boolean;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'site_analytics_events_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      site_analytics_daily_rollups: {
        Row: {
          id: string;
          rollup_date: string;
          school_id: string | null;
          device_type: AnalyticsDeviceType;
          route_path: string;
          unique_sessions: number;
          page_views: number;
          community_events: number;
          engagement_events: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          rollup_date: string;
          school_id?: string | null;
          device_type: AnalyticsDeviceType;
          route_path: string;
          unique_sessions?: number;
          page_views?: number;
          community_events?: number;
          engagement_events?: number;
          updated_at?: string;
        };
        Update: {
          unique_sessions?: number;
          page_views?: number;
          community_events?: number;
          engagement_events?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'site_analytics_daily_rollups_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      school_invite_codes: {
        Row: {
          id: string;
          school_id: string;
          code: string;
          label: string;
          grade_level: string | null;
          section: string | null;
          assigned_role: 'student';
          max_uses: number;
          used_count: number;
          expires_at: string;
          is_active: boolean;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          code: string;
          label: string;
          grade_level?: string | null;
          section?: string | null;
          assigned_role?: 'student';
          max_uses?: number;
          used_count?: number;
          expires_at: string;
          is_active?: boolean;
          created_by: string;
          created_at?: string;
        };
        Update: {
          label?: string;
          grade_level?: string | null;
          section?: string | null;
          max_uses?: number;
          expires_at?: string;
          is_active?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'school_invite_codes_school_id_fkey';
            columns: ['school_id'];
            isOneToOne: false;
            referencedRelation: 'schools';
            referencedColumns: ['id'];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: {
          endpoint?: string;
          p256dh?: string;
          auth?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      current_user_school_id: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      current_user_role: {
        Args: Record<PropertyKey, never>;
        Returns: UserRole | null;
      };
      current_user_account_status: {
        Args: Record<PropertyKey, never>;
        Returns: AccountStatus | null;
      };
      current_user_is_active: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_super_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_platform_super_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      current_user_is_super_admin_flag: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_school_admin: {
        Args: { target_school_id: string };
        Returns: boolean;
      };
      is_school_staff: {
        Args: { target_school_id: string };
        Returns: boolean;
      };
      has_grievance_queue_access: {
        Args: { target_school_id: string };
        Returns: boolean;
      };
      set_active_academic_year: {
        Args: { target_school_id: string; target_year_id: string };
        Returns: Database['public']['Tables']['academic_years']['Row'];
      };
      get_student_grievances: {
        Args: { p_reporter_hash: string };
        Returns: Database['public']['Tables']['grievances']['Row'][];
      };
      get_student_grievance_history: {
        Args: { p_reporter_hash: string };
        Returns: Database['public']['Tables']['grievance_history']['Row'][];
      };
      get_app_feedback_feed: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          tracking_code: string;
          category: FeedbackCategory;
          title: string;
          description: string;
          rating: number | null;
          status: FeedbackStatus;
          priority: FeedbackPriority;
          upvote_count: number;
          submitter_role: string;
          is_mine: boolean;
          has_voted: boolean;
          school_code: string | null;
          created_at: string;
          updated_at: string;
        }[];
      };
      get_platform_schools_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
          school_code: string;
          logo_url: string | null;
          preferred_language: string;
          status: SchoolStatus;
          pilot_ends_at: string | null;
          created_at: string;
          updated_at: string;
          student_count: number;
          teacher_count: number;
          staff_count: number;
          active_academic_year: string | null;
        }[];
      };
      get_platform_insights_summary: {
        Args: { days_back?: number };
        Returns: PlatformInsightsSummary;
      };
      get_platform_school_activity: {
        Args: { days_back?: number };
        Returns: PlatformSchoolActivityPayload;
      };
      preview_school_invite_code: {
        Args: { p_code: string };
        Returns: SchoolInvitePreview;
      };
      redeem_school_invite_code: {
        Args: { p_code: string };
        Returns: RedeemInviteResult;
      };
    };
    Enums: {
      user_role: UserRole;
      account_status: AccountStatus;
      enrollment_status: EnrollmentStatus;
      school_status: SchoolStatus;
      grievance_category: GrievanceCategory;
      grievance_status: GrievanceStatus;
      feedback_category: FeedbackCategory;
      feedback_status: FeedbackStatus;
      feedback_priority: FeedbackPriority;
    };
    CompositeTypes: Record<string, never>;
  };
};

export type PublicSchema = Database['public'];
export type TableName = keyof PublicSchema['Tables'];

export type School = PublicSchema['Tables']['schools']['Row'];
export type SchoolInsert = PublicSchema['Tables']['schools']['Insert'];
export type SchoolUpdate = PublicSchema['Tables']['schools']['Update'];

export type Profile = PublicSchema['Tables']['profiles']['Row'];
export type ProfileInsert = PublicSchema['Tables']['profiles']['Insert'];
export type ProfileUpdate = PublicSchema['Tables']['profiles']['Update'];

export type AcademicYear = PublicSchema['Tables']['academic_years']['Row'];
export type AcademicYearInsert = PublicSchema['Tables']['academic_years']['Insert'];
export type AcademicYearUpdate = PublicSchema['Tables']['academic_years']['Update'];

export type StudentEnrollment = PublicSchema['Tables']['student_enrollments']['Row'];
export type StudentEnrollmentInsert = PublicSchema['Tables']['student_enrollments']['Insert'];
export type StudentEnrollmentUpdate = PublicSchema['Tables']['student_enrollments']['Update'];

export type Grievance = PublicSchema['Tables']['grievances']['Row'];
export type GrievanceInsert = PublicSchema['Tables']['grievances']['Insert'];
export type GrievanceUpdate = PublicSchema['Tables']['grievances']['Update'];

export type GrievanceHistoryEntry = PublicSchema['Tables']['grievance_history']['Row'];
export type GrievanceHistoryInsert = PublicSchema['Tables']['grievance_history']['Insert'];

export type AppFeedback = PublicSchema['Tables']['app_feedback']['Row'];
export type AppFeedbackInsert = PublicSchema['Tables']['app_feedback']['Insert'];
export type AppFeedbackUpdate = PublicSchema['Tables']['app_feedback']['Update'];

export type FeedbackReply = PublicSchema['Tables']['feedback_replies']['Row'];
export type FeedbackReplyInsert = PublicSchema['Tables']['feedback_replies']['Insert'];

export type FeedbackVote = PublicSchema['Tables']['feedback_votes']['Row'];
export type FeedbackAttachment = PublicSchema['Tables']['feedback_attachments']['Row'];
export type FeedbackFeedItem =
  PublicSchema['Functions']['get_app_feedback_feed']['Returns'][number];
export type PlatformSchoolOverview =
  PublicSchema['Functions']['get_platform_schools_overview']['Returns'][number];

export type CommunityChannel = PublicSchema['Tables']['community_channels']['Row'];
export type CommunityChannelInsert =
  PublicSchema['Tables']['community_channels']['Insert'];
export type CommunityChannelUpdate =
  PublicSchema['Tables']['community_channels']['Update'];
export type CommunityThread = PublicSchema['Tables']['community_threads']['Row'];
export type CommunityThreadSupport =
  PublicSchema['Tables']['community_thread_supports']['Row'];
export type CommunityReply = PublicSchema['Tables']['community_replies']['Row'];

export type Announcement = PublicSchema['Tables']['announcements']['Row'];
export type Poll = PublicSchema['Tables']['polls']['Row'];
export type PollOption = PublicSchema['Tables']['poll_options']['Row'];
export type SchoolEvent = PublicSchema['Tables']['events']['Row'];
export type SupportSession = PublicSchema['Tables']['support_sessions']['Row'];
export type SiteAnalyticsEvent = PublicSchema['Tables']['site_analytics_events']['Row'];
export type SiteAnalyticsDailyRollup = PublicSchema['Tables']['site_analytics_daily_rollups']['Row'];
export type SchoolInviteCode = PublicSchema['Tables']['school_invite_codes']['Row'];
export type SchoolInviteCodeInsert = PublicSchema['Tables']['school_invite_codes']['Insert'];
export type SchoolInviteCodeUpdate = PublicSchema['Tables']['school_invite_codes']['Update'];
