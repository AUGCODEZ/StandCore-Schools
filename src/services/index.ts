export {
  type ServiceError,
  type ServiceResult,
} from './base';

export {
  DEFAULT_DEMO_SCHOOL_CODE,
  getCurrentSession,
  getCurrentUser,
  isEmailFormat,
  listenToAuthChanges,
  refreshSession,
  requestPasswordReset,
  type SelfServeRole,
  signIn,
  type SignInCredentials,
  type SignInResult,
  signOut,
  signUp,
  type SignUpCredentials,
  type SignUpResult,
  updatePassword,
  validatePasswordStrength,
} from './auth.service';

export {
  createSchool,
  getPlatformSchoolsOverview,
  getSchoolByCode,
  getSchoolById,
  listSchools,
  type OnboardSchoolInput,
  type PlatformSchoolOverview,
  provisionSchoolLeader,
  type SchoolStatus,
  setSchoolStatus,
  updateSchool,
  type UpdateSchoolMetadataInput,
} from './schools.service';

export {
  getCurrentUserProfile,
  getProfileById,
  listSchoolProfiles,
  type SchoolUserAdminUpdate,
  type SelfProfileUpdate,
  updateOwnProfile,
  updateSchoolUserProfile,
} from './profiles.service';

export {
  createAcademicYear,
  getActiveAcademicYear,
  listAcademicYearsBySchool,
  setActiveAcademicYear,
  updateAcademicYear,
} from './academicYears.service';

export {
  createStudentEnrollment,
  type EnrollmentFilters,
  listEnrollmentsBySchool,
  listStudentEnrollments,
  updateStudentEnrollment,
} from './enrollments.service';

export {
  type BulkOnboardingCandidate,
  type BulkOnboardingValidationResult,
  provisionSchoolAccount,
  type ProvisionUserInput,
  validateCsvOnboardingRows,
} from './provisioning.service';

export {
  type RelayChatMessage,
  type RelayChatResponse,
  sendRelayAiMessage,
} from './relayAi.service';

export {
  computeReporterHash,
  generateGrievanceTrackingCode,
  getGrievanceCategoryLabel,
  getGrievanceStatusMeta,
  GRIEVANCE_CATEGORIES,
  GRIEVANCE_STATUS_OPTIONS,
  type GrievanceCategoryOption,
  type GrievanceWithHistory,
  isSensitiveGrievanceCategory,
  listGrievancesForRole,
  mapRelayCategoryToGrievanceCategory,
  submitGrievance,
  type SubmitGrievanceInput,
  type SubmitGrievanceResponse,
  subscribeDemoGrievances,
  updateGrievanceStatus,
} from './grievances.service';

export {
  ALLOWED_SCREENSHOT_MIME_TYPES,
  buildFeedbackStoragePath,
  FEEDBACK_ATTACHMENT_BUCKET,
  FEEDBACK_CATEGORIES,
  FEEDBACK_PRIORITY_OPTIONS,
  FEEDBACK_STATUS_OPTIONS,
  type FeedbackAttachmentPublic,
  type FeedbackCategoryOption,
  type FeedbackRecordBundle,
  type FeedbackReplyPublic,
  getFeedbackAttachmentSignedUrl,
  getFeedbackCategoryMeta,
  getFeedbackPriorityMeta,
  getFeedbackStatusMeta,
  isFeedbackPublicCategory,
  listFeedbackFeed,
  MAX_FEEDBACK_SCREENSHOT_BYTES,
  postOfficialFeedbackReply,
  resetPreviewFeedbackStore,
  submitAppFeedback,
  type SubmitAppFeedbackInput,
  toggleFeedbackVote,
  updateFeedbackTriage,
  validateFeedbackScreenshot,
} from './feedback.service';
