/* The client of Artemis's API, for its web client and its mobile app alike (see the SDK's Clients). */

export { activityOf } from './activity.ts';
export { type AnswerBubble, answerBubbles, type BlockKind } from './answer-bubbles.ts';
export { type AnswerCard, type AnswerPart, answerParts, cardKeyOf } from './answer-parts.ts';
export { reactionOf } from './answer-reaction.ts';
export { fetchCapabilities } from './capabilities.api.ts';
export { fetchConversationCompaction, fetchRawMessage } from './compaction.api.ts';
export {
  answerWait,
  type ConversationPage,
  deleteAllConversations,
  deleteConversation,
  exportUrl,
  fetchConversation,
  fetchConversations,
  fetchMainConversation,
  followTurn,
  type SteerInput,
  selectBranch,
  startTurn,
  steerTurn,
  stopTurn,
  undoTrace,
  updateConversation,
} from './conversations.api.ts';
export {
  fileContentUrl,
  fileIdOf,
  uploadFile,
} from './files.api.ts';
export {
  LIVE_TRANSCRIPTION_RATE,
  type LiveTranscription,
  type LiveTranscriptionHandlers,
  openLiveTranscription,
} from './live-transcription.ts';
export {
  type ActivityPart,
  approvalsOf,
  attachedEntitiesOf,
  attachedFilesOf,
  type FilePart,
  filesOf,
  isRunning,
  linkedFilesOf,
  openWaitsOf,
  type ReasoningPart,
  type Segment,
  segmentsOf,
  sentMessageOf,
  sourcesOf,
  type ToolStatus,
  textOf,
  toolInputOf,
  toolResultOf,
  toolStatusOf,
} from './message-parts.ts';
export {
  ARTEMIS_CLIENT_MESSAGES,
  type ArtemisClientMessages,
  TOOL_STEP_MESSAGES,
  type ToolStepMessages,
} from './messages/index.ts';
export { fetchSearchResults } from './search.api.ts';
export { type PendingSteer, pendingSteersOf, type SteerMessage, useSteers } from './steers.ts';
export { fetchCards } from './things.api.ts';
export {
  type ThreadEntry,
  type ThreadItem,
  type ThreadSide,
  threadItemsOf,
} from './thread-items.ts';
export {
  describeToolStep,
  reachesEntities,
  type ToolStepDescription,
  type ToolStepIcon,
  type TypePlural,
} from './tool-steps.ts';
export { createTranscriptionSession, transcribe } from './transcriptions.api.ts';
export {
  createTurnStreams,
  FOLLOW_AGAIN_DELAY_MS,
  RELEASE_GRACE_MS,
  type TurnStream,
  type TurnStreams,
  turnStreamsOf,
} from './turn-streams.ts';
export {
  appendFile,
  type UploadBody,
} from './upload-body.ts';
export { useApproval } from './use-approval.ts';
export { useAttachableTypes } from './use-attachable-types.ts';
export {
  type Attachments,
  type PendingAttachment,
  type PickedFile,
  useAttachments,
} from './use-attachments.ts';
export {
  CAPABILITIES_QUERY_KEY,
  useCapabilities,
} from './use-capabilities.ts';
export { useCards } from './use-cards.ts';
export { useConversationCompaction } from './use-conversation-compaction.ts';
export {
  type ConversationPages,
  conversationQueryKeys,
  refreshConversation,
  useConversation,
  useConversations,
  useDeleteAllConversations,
  useDeleteConversation,
  useMainConversation,
  useRefreshConversation,
  useSelectBranch,
  useUpdateConversation,
} from './use-conversations.ts';
export {
  type EntityAttachments,
  type OfferedType,
  type PendingEntity,
  type PickedEntity,
  useEntityAttachments,
} from './use-entity-attachments.ts';
export { useArtemisPreferences } from './use-preferences.ts';
export { type Question, useQuestion } from './use-question.ts';
export { useRawMessage } from './use-raw-message.ts';
export {
  SEARCH_DEBOUNCE_MS,
  searchQueryKeys,
  useSearch,
} from './use-search.ts';
export {
  type Turn,
  useKeepTurn,
  useSendTurn,
  useStopTurn,
  useTurn,
  useTurnStreams,
} from './use-turn.ts';
export { useUndoTrace } from './use-undo-trace.ts';
export {
  useImageSearches,
  useProductLookup,
} from './use-visuals.ts';
export {
  faviconUrl,
  lookUpProduct,
  pictureUrl,
  searchImages,
} from './visuals.api.ts';
