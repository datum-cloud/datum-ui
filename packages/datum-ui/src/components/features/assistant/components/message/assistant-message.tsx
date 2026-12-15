'use client'

import type { UIMessage } from 'ai'
import type { ExtraProps } from 'streamdown'
import type {
  AssistantChoiceOption,
  AssistantChoicesData,
  AssistantPlanData,
  AssistantTurnStatus,
  ConversationDensity,
} from '../../types'
import {
  blockedImageLink,
  activeToolPart as findActiveToolPart,
  isAllowedImageSrc,
  isReasoningUIPart,
  isStreamingMessage,
  isTextUIPart,
  isToolUIPart,
  hasText as messageHasText,
  messageText,
  showInitialLoading as shouldShowInitialLoading,
  showToolIndicator as shouldShowToolIndicator,
  toolLabel,
} from '@datum-cloud/datum-ui-assistant-core'
import { code } from '@streamdown/code'
import { Download } from 'lucide-react'
import { createContext, Fragment, use } from 'react'
import { Streamdown } from 'streamdown'
import { useCopyToClipboard } from '../../../../../hooks/use-copy-to-clipboard'
import { cn } from '../../../../../utils/cn'
import { Badge } from '../../../../base/badge'
import { Tooltip } from '../../../../base/tooltip'
import { Icon } from '../../../../icons/icon-wrapper'
import { CopyStateIcon } from '../../../_shared'
import { PatchLoaderCurious } from '../../../patch'
import { useAssistantConfig } from '../../context'
import { CHOICES_PART_TYPE, PLAN_PART_TYPE, turnStatusOf } from '../../types'
import { AssistantAvatar } from './assistant-avatar'
import { FIRST_LINE_CLASSES } from './avatar-layout'
import { AssistantChoiceChips } from './choice-chips'
import { LoadingDots } from './loading-dots'
import { AssistantPlanCard } from './plan-card'
import { ShimmerText } from './shimmer-text'
import { ThinkingBlock } from './thinking-block'
import 'streamdown/styles.css'

interface AssistantMessageProps {
  msg: UIMessage
  isLastMessage: boolean
  status: string
  /**
   * `compact` puts the assistant avatar beside the turn, tightens markdown
   * spacing (headings render at body size), sets inline code as plain mono
   * text, and leaves out the copy and download actions (a host's own
   * `messageActions` still render).
   */
  density?: ConversationDensity
  /**
   * Called when the person picks an option of a question in this turn (a
   * `data-choices` part). The host sends the option's label as their reply.
   */
  onChoose?: (option: AssistantChoiceOption) => void
  /**
   * Whether this turn's question can still be answered: the host passes true
   * only for the latest turn once it has finished streaming.
   */
  canChoose?: boolean
  /** Called when the person approves a plan in this turn (a `data-plan` part), with its id. */
  onApprovePlan?: (planId: string) => void
  /** Called when the person asks to change a plan in this turn. */
  onChangePlan?: (planId: string) => void
  /** The id of the newest plan in the conversation; any other reads as replaced. */
  latestPlanId?: string
  /** Whether a plan can be approved now: the conversation is idle. */
  canApprovePlan?: boolean
}

/** True inside a reply link, where a nested link would be invalid HTML. */
const InsideLinkContext = createContext(false)

/**
 * An image the host has not allowed (see `imageOrigins`) is never fetched: a
 * prompt-injected image URL would otherwise leak data the moment the reply
 * renders. A web URL shows as a link the person can choose to open, unless the
 * image already sits inside a link; anything else shows as text.
 */
function BlockedImage({ src, alt }: { src?: string, alt?: string }) {
  const { renderLink } = useAssistantConfig()
  const insideLink = use(InsideLinkContext)
  const { label, href } = blockedImageLink(src, alt)
  return href && !insideLink ? renderLink({ href, children: label }) : <span>{label}</span>
}

/** Streamdown overrides shared by both densities (code surfaces). */
const STREAMDOWN_BASE_CLASSES
  = '**:data-[streamdown=\'code-block-body\']:bg-card **:data-[streamdown=\'inline-code\']:bg-card dark:**:data-[streamdown=\'inline-code\']:bg-accent **:data-[streamdown=\'inline-code\']:border'

/**
 * Markdown overrides for `compact`: tighter blocks, headings at body size, and
 * inline code that reads as part of the sentence (a long image reference wraps
 * anywhere instead of breaking the line around a bordered pill).
 */
const COMPACT_MARKDOWN_CLASSES = cn(
  'space-y-2',
  // The avatar slot is one of these lines tall; keep the two in step.
  FIRST_LINE_CLASSES,
  '[&_li]:py-0.5',
  '[&_:is(h1,h2,h3,h4,h5,h6)]:mt-3 [&_:is(h1,h2,h3,h4,h5,h6)]:mb-1',
  '[&_:is(h1,h2,h3,h4,h5,h6)]:text-sm [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold',
  '**:data-[streamdown=\'code-block-body\']:bg-card',
  '**:data-[streamdown=\'inline-code\']:bg-transparent **:data-[streamdown=\'inline-code\']:p-0',
  '**:data-[streamdown=\'inline-code\']:text-[0.95em] **:data-[streamdown=\'inline-code\']:[overflow-wrap:anywhere]',
)

export function AssistantMessage({
  msg,
  isLastMessage,
  status,
  density = 'default',
  onChoose,
  canChoose = false,
  onApprovePlan,
  onChangePlan,
  latestPlanId,
  canApprovePlan = false,
}: AssistantMessageProps) {
  const { toolLabels, showReasoning, messageActions, renderLink, renderToolOutput, imageOrigins }
    = useAssistantConfig()
  const isStreaming = isStreamingMessage({ isLastMessage, status })
  const hasText = messageHasText(msg)
  const activeToolPart = findActiveToolPart(msg)
  const showInitialLoading = shouldShowInitialLoading({ msg, isLastMessage, status })
  const compact = density === 'compact'
  const turnStatus = turnStatusOf(msg)
  const showTurnStatus = !isStreaming && turnStatus !== 'completed'
  // A stopped or failed turn can keep a tool part that never finished; its
  // badge is the last word, so the "working" line must not stay under it.
  const showToolIndicator = !showTurnStatus && shouldShowToolIndicator({ msg, isLastMessage })

  const body = (
    <>
      {msg.parts.map((part, i) => {
        if (isReasoningUIPart(part)) {
          if (!showReasoning)
            return null
          const isThinkingStreaming = isStreaming && i === msg.parts.length - 1
          return <ThinkingBlock key={i} text={part.text} isStreaming={isThinkingStreaming} />
        }

        if (isTextUIPart(part) && part.text) {
          return (
            <Streamdown
              key={i}
              className={cn(
                compact
                  ? COMPACT_MARKDOWN_CLASSES
                  : `${STREAMDOWN_BASE_CLASSES} [&_h2]:text-xl [&_h3]:text-lg`,
                isStreaming
                && '**:data-[streamdown=\'inline-code\']:animate-[sd-blurIn_300ms_ease-out_both]',
              )}
              isAnimating={isStreaming}
              plugins={{ code }}
              animated={{
                animation: 'blurIn',
                duration: 300,
                easing: 'ease-out',
                sep: 'word',
                stagger: 30,
              }}
              components={{
                a: ({
                  href,
                  children,
                }: React.AnchorHTMLAttributes<HTMLAnchorElement> & ExtraProps) => (
                  <InsideLinkContext value>{renderLink({ href, children })}</InsideLinkContext>
                ),
                img: ({ src, alt }: React.ImgHTMLAttributes<HTMLImageElement> & ExtraProps) =>
                  isAllowedImageSrc(src, imageOrigins)
                    ? (
                        <img
                          src={src}
                          alt={alt ?? ''}
                          className="my-2 inline-block max-h-16 rounded-full"
                          referrerPolicy="no-referrer"
                        />
                      )
                    : <BlockedImage src={src} alt={alt} />,
                // A <picture> source would let the browser fetch its own
                // srcset instead of the checked <img>, from any origin.
                source: () => null,
              }}
            >
              {part.text}
            </Streamdown>
          )
        }

        if (part.type === CHOICES_PART_TYPE) {
          return (
            <AssistantChoiceChips
              key={i}
              data={(part as { data: AssistantChoicesData }).data}
              onChoose={onChoose}
              disabled={!canChoose}
            />
          )
        }

        if (part.type === PLAN_PART_TYPE) {
          const { id, data } = part as { id?: string, data: AssistantPlanData }
          // A part with no id is malformed: show it, but nothing can name it
          // to approve, and it must not read as replaced either.
          const latest = !id || latestPlanId === undefined || latestPlanId === id
          return (
            <AssistantPlanCard
              key={i}
              data={data}
              latest={latest}
              canApprove={canApprovePlan && latest && id !== undefined && onApprovePlan !== undefined}
              onApprove={() => id && onApprovePlan?.(id)}
              onChange={() => id && onChangePlan?.(id)}
            />
          )
        }

        // Completed tool calls are invisible by default — a host opts a specific
        // tool into rendering its own output inline (cloud-portal turns an
        // `openSupportTicket` result into a button).
        if (isToolUIPart(part) && part.state === 'output-available' && renderToolOutput) {
          const rendered = renderToolOutput(part, msg)
          if (rendered)
            return <Fragment key={i}>{rendered}</Fragment>
        }

        return null
      })}

      {/* Compact shows the wait in the avatar column instead. */}
      {showInitialLoading && !compact && (
        <div className="py-1">
          <PatchLoaderCurious label="Thinking" className="h-8 w-auto" />
        </div>
      )}

      {showToolIndicator && activeToolPart && (
        <div className="text-muted-foreground flex items-center gap-1.5 py-1 text-xs">
          {/* Compact's avatar already animates, so the label shimmers instead of dots. */}
          {compact
            ? <ShimmerText>{toolLabel(activeToolPart, toolLabels)}</ShimmerText>
            : (
                <>
                  <LoadingDots />
                  <span>{toolLabel(activeToolPart, toolLabels)}</span>
                </>
              )}
        </div>
      )}

      {showTurnStatus && <TurnStatusMarker status={turnStatus} />}

      {!isStreaming
        && hasText
        && (messageActions ? messageActions(msg) : !compact && <MessageActions msg={msg} />)}
    </>
  )

  if (!compact)
    return <div className="text-foreground w-full text-sm">{body}</div>

  return (
    // The avatar slot is the first line's height at the row's top, so Patch
    // centres on the first line of text.
    <div className="text-foreground flex w-full items-start gap-3 text-sm" data-density="compact">
      <AssistantAvatar streaming={isStreaming} waiting={isStreaming && !hasText} />
      <div className="min-w-0 flex-1">{body}</div>
    </div>
  )
}

/**
 * Says a turn did not finish, under whatever partial answer it kept. Drawn
 * even when the turn has no text, so a stop before the first word or a
 * failure with no answer is still visible.
 */
function TurnStatusMarker({ status }: { status: Exclude<AssistantTurnStatus, 'completed'> }) {
  const interrupted = status === 'interrupted'
  return (
    <div data-slot="turn-status" data-status={status} className="mt-1.5 flex">
      <Badge type={interrupted ? 'muted' : 'warning'} theme="light">
        {interrupted ? 'Stopped' : 'Didn’t finish'}
      </Badge>
    </div>
  )
}

function MessageActions({ msg }: { msg: UIMessage }) {
  const [copied, copy] = useCopyToClipboard()

  const handleCopy = () => {
    void copy(messageText(msg))
  }

  const handleDownload = () => {
    const blob = new Blob([messageText(msg)], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'assistant-message.md'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div data-slot="message-actions" className="text-muted-foreground/60 mt-1.5 flex items-center gap-0.5">
      <Tooltip message={copied ? 'Copied' : 'Copy'} side="top">
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy message"
          className="hover:text-foreground rounded p-1 transition-colors"
        >
          <CopyStateIcon copied={copied} className="size-3.5" size={16} strokeWidth={1} absoluteStrokeWidth />
        </button>
      </Tooltip>
      <Tooltip message="Download as Markdown" side="top">
        <button
          type="button"
          onClick={handleDownload}
          aria-label="Download message"
          className="hover:text-foreground rounded p-1 transition-colors"
        >
          <Icon icon={Download} className="size-3.5" />
        </button>
      </Tooltip>
    </div>
  )
}
