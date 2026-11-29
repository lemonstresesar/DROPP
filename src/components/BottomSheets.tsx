import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Check,
  Clock,
  Copy,
  Heart,
  Minus,
  Plus,
  RotateCcw,
  Send,
  Share2,
  ShoppingBag,
  X,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type {
  DirectoryEntry,
  FeedPost,
  LocalCartPreviewItem,
  PostComment,
  ShopProfile,
  UserSession,
} from '../types/dropp';
import { formatFcfa } from '../utils/formatters';
import {
  computePostEffectiveUnitPrice,
  computeReferralDiscountFcfa,
  formatPromoCountdown,
  getEffectivePromoPercent,
  isPostDeleted,
  isPostOrderable,
} from '../utils/commerce';
import {
  canCreateRfq,
  canRequestVendorKyc,
  isApprovedVendorUser,
  isPendingVendorUser,
} from '../utils/permissions';

interface SheetWrapperProps {
  title: string;
  onClose: () => void;
  closeLabel: string;
  children: React.ReactNode;
}

const SheetWrapper: React.FC<SheetWrapperProps> = ({
  title,
  onClose,
  closeLabel,
  children,
}) => (
  <div
    className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/65 backdrop-blur-sm"
    onClick={onClose}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-md bg-[var(--dropp-elevated)] border-t lg:border border-[var(--dropp-border)] rounded-t-3xl lg:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
    >
      <div className="pt-2.5 pb-1 flex justify-center lg:hidden">
        <span className="w-10 h-1 rounded-full bg-[var(--dropp-border-strong)]" aria-hidden="true" />
      </div>
      <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--dropp-border)]">
        <h2 className="text-base font-semibold text-[var(--dropp-text)]">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--dropp-muted)] hover:text-[var(--dropp-text)] hover:bg-[var(--dropp-surface-alt)] transition-colors"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 pt-4 pb-7">{children}</div>
    </div>
  </div>
);

interface CommentsSheetProps {
  t: DroppDictionary;
  post: FeedPost;
  comments: PostComment[];
  isAuthenticated: boolean;
  currentUserId?: string;
  canComment?: boolean;
  blockedHint?: string;
  onRequireAuth: () => void;
  onAddComment: (
    postId: string,
    text: string,
    options?: { parentId?: string; mentions?: string[] }
  ) => void;
  onToggleCommentLike?: (postId: string, commentId: string) => void;
  onRetryComment: (postId: string, commentId: string) => void;
  onSelectMentionShop?: (handle: string) => void;
  onClose: () => void;
}

export const CommentsSheet: React.FC<CommentsSheetProps> = ({
  t,
  post,
  comments,
  isAuthenticated,
  currentUserId,
  canComment = true,
  blockedHint,
  onRequireAuth,
  onAddComment,
  onToggleCommentLike,
  onRetryComment,
  onSelectMentionShop,
  onClose,
}) => {
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<{ commentId: string; authorName: string } | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionSuggestions, setMentionSuggestions] = useState<DirectoryEntry[]>([]);

  useEffect(() => {
    const match = text.match(/@([a-zA-Z0-9_.-]{1,24})$/);
    if (!match) {
      setMentionQuery(null);
      setMentionSuggestions([]);
      return;
    }
    const q = match[1];
    setMentionQuery(q);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/directory?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const json = (await res.json()) as { entries?: DirectoryEntry[] };
        setMentionSuggestions(Array.isArray(json.entries) ? json.entries.slice(0, 6) : []);
      } catch {
        setMentionSuggestions([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [text]);

  const applyMention = (handle: string) => {
    const cleanHandle = handle.startsWith('@') ? handle : `@${handle}`;
    setText((prev) => prev.replace(/@([a-zA-Z0-9_.-]{1,24})$/, `${cleanHandle} `));
    setMentionQuery(null);
    setMentionSuggestions([]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    if (!canComment) return;
    if (!text.trim()) return;
    const mentions = Array.from(
      new Set((text.match(/@([a-zA-Z0-9_.-]+)/g) || []).map((m) => m.slice(1)))
    );
    onAddComment(post.postId, text, {
      parentId: replyTo?.commentId,
      mentions,
    });
    setText('');
    setReplyTo(null);
    setMentionSuggestions([]);
  };

  const topLevelComments = comments.filter((c) => !c.parentId);
  const repliesByParent = comments.reduce<Record<string, PostComment[]>>((acc, c) => {
    if (c.parentId) {
      acc[c.parentId] = [...(acc[c.parentId] || []), c];
    }
    return acc;
  }, {});

  const renderCommentText = (raw: string) =>
    raw.split(/(@[a-zA-Z0-9_.-]+)/g).map((part, i) =>
      part.startsWith('@') && part.length > 1 ? (
        <button
          key={i}
          type="button"
          onClick={() => onSelectMentionShop?.(part)}
          className="text-[var(--dropp-accent)] font-semibold hover:underline"
        >
          {part}
        </button>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );

  const renderCommentCard = (c: PostComment, isReply = false) => {
    const isLiked = Boolean(currentUserId && c.likedByUserIds?.includes(currentUserId));
    return (
      <div
        key={c.commentId}
        className={`flex flex-col gap-1 ${
          isReply
            ? 'ml-4 pl-3 border-l border-[var(--dropp-border)] pt-2'
            : 'border-b border-[var(--dropp-border)] pb-3 last:border-0'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-semibold text-[var(--dropp-muted)]">
              {c.authorName}
            </span>
            {c.authorRole === 'vendor' && (
              <span className="px-1.5 py-0.5 rounded bg-[var(--dropp-accent)]/15 text-[var(--dropp-accent)] text-[10px] font-bold">
                Vendeur
              </span>
            )}
            {c.isVerifiedPurchase && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-semibold">
                {t.product.verifiedPurchase}
              </span>
            )}
            {c.isDemo && (
              <span className="text-[10px] font-normal text-[var(--dropp-muted)]/80">
                · {t.product.demoBadge}
              </span>
            )}
          </div>
          {c.deliveryStatus === 'pending' && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[#9A5B00] dark:text-[#F5A524]">
              <Clock className="w-3 h-3" aria-hidden="true" />
              {t.sheets.statusPending}
            </span>
          )}
          {c.deliveryStatus === 'failed' && (
            <button
              type="button"
              onClick={() => onRetryComment(post.postId, c.commentId)}
              className="inline-flex items-center gap-1 text-[11px] text-[#B42328] dark:text-[#FCA5A5] hover:underline"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              {t.sheets.statusFailed}
            </button>
          )}
        </div>
        <p className="text-sm text-[var(--dropp-text)] leading-relaxed">{renderCommentText(c.text)}</p>
        <div className="flex items-center gap-4 text-[11px] text-[var(--dropp-muted)] pt-0.5">
          {onToggleCommentLike && c.deliveryStatus !== 'pending' && (
            <button
              type="button"
              onClick={() => onToggleCommentLike(post.postId, c.commentId)}
              className={`inline-flex items-center gap-1 hover:text-[var(--dropp-text)] ${
                isLiked ? 'text-[#FF5A1F] font-semibold' : ''
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-[#FF5A1F]' : ''}`} aria-hidden="true" />
              <span className="tabular-nums">{c.likesCount || 0}</span>
            </button>
          )}
          {!isReply && isAuthenticated && canComment && (
            <button
              type="button"
              onClick={() => setReplyTo({ commentId: c.commentId, authorName: c.authorName })}
              className="hover:text-[var(--dropp-text)] font-medium"
            >
              Répondre
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <SheetWrapper
      title={`${t.sheets.commentsTitle} (${comments.length})`}
      onClose={onClose}
      closeLabel={t.actions.close}
    >
      <div className="space-y-4 pb-4">
        {comments.length === 0 ? (
          <p className="text-sm text-[var(--dropp-muted)] text-center py-6">{t.sheets.commentsEmpty}</p>
        ) : (
          topLevelComments.map((c) => (
            <div key={c.commentId} className="space-y-2">
              {renderCommentCard(c, false)}
              {(repliesByParent[c.commentId] || []).map((reply) => renderCommentCard(reply, true))}
            </div>
          ))
        )}
      </div>

      {mentionQuery !== null && mentionSuggestions.length > 0 && (
        <div className="mb-2 p-1.5 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] space-y-1">
          {mentionSuggestions.map((entry) => (
            <button
              key={`${entry.kind}-${entry.uid}-${entry.handle}`}
              type="button"
              onClick={() => applyMention(entry.handle)}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-[var(--dropp-surface-alt)] flex items-center justify-between text-xs text-left"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--dropp-text)]">
                <span>@{entry.handle.replace(/^@/, '')}</span>
                {entry.isCertified && (
                  <BadgeCheck className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                )}
              </span>
              <span className="text-[11px] text-[var(--dropp-muted)]">
                {entry.displayName} · {entry.kind === 'shop' ? 'Boutique' : 'Membre'}
              </span>
            </button>
          ))}
        </div>
      )}

      {replyTo && (
        <div className="mb-2 px-3 py-1.5 rounded-lg bg-[var(--dropp-surface)] border border-[var(--dropp-border)] flex items-center justify-between text-xs text-[var(--dropp-muted)]">
          <span>Réponse à {replyTo.authorName}</span>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            aria-label={t.actions.cancel}
            className="text-[var(--dropp-text)] hover:text-[#FF5A1F]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="sticky bottom-0 pt-3 bg-[var(--dropp-elevated)] border-t border-[var(--dropp-border)] flex items-center gap-2">
        <input
          type="text"
          value={text}
          disabled={isAuthenticated && !canComment}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            !isAuthenticated
              ? t.sheets.loginToInteract
              : !canComment
              ? blockedHint || t.errors.suspendedBlocked
              : `${t.sheets.commentPlaceholder} (@tag)`
          }
          aria-label={t.sheets.commentPlaceholder}
          maxLength={400}
          className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)] placeholder:text-[var(--dropp-muted)] focus:outline-none focus:border-[var(--dropp-accent)] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={isAuthenticated && !canComment}
          aria-label={t.sheets.sendComment}
          className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[#FF5A1F] text-white font-bold text-sm flex items-center justify-center hover:bg-[#E54E19] transition-colors shrink-0 disabled:opacity-40"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </SheetWrapper>
  );
};

interface QuickOrderSheetProps {
  t: DroppDictionary;
  post: FeedPost;
  cartCount: number;
  canOrder?: boolean;
  blockedHint?: string;
  firstOrderReferralDiscountEligible?: boolean;
  onAddToCart: (item: LocalCartPreviewItem) => void;
  onOpenCart: () => void;
  onClose: () => void;
}

export const QuickOrderSheet: React.FC<QuickOrderSheetProps> = ({
  t,
  post,
  cartCount,
  canOrder = true,
  blockedHint,
  firstOrderReferralDiscountEligible = false,
  onAddToCart,
  onOpenCart,
  onClose,
}) => {
  const variantsList =
    post.variants.length > 0 ? post.variants : [{ id: 'v1', label: 'Standard', priceDeltaFcfa: 0 }];
  const defaultVariant = variantsList[0];
  const [variantQtys, setVariantQtys] = useState<Record<string, number>>(() => ({
    [defaultVariant.id]: post.moq,
  }));
  const [sampleVariantId, setSampleVariantId] = useState(defaultVariant.id);
  const [isSample, setIsSample] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const deleted = isPostDeleted(post);
  const orderable = isPostOrderable(post);
  const activePromoPct = getEffectivePromoPercent(post);
  const promoCountdown = activePromoPct > 0 ? formatPromoCountdown(post.promoExpiresAt) : '';

  const totalNonSampleQty = variantsList.reduce((sum, v) => sum + (variantQtys[v.id] || 0), 0);
  const effectiveTotalQty = isSample ? 1 : totalNonSampleQty;
  const moqSatisfied = isSample || totalNonSampleQty >= post.moq;

  const totalFcfa = isSample
    ? computePostEffectiveUnitPrice(
        post,
        variantsList.find((v) => v.id === sampleVariantId)?.priceDeltaFcfa || 0,
        1,
        true
      )
    : variantsList.reduce((sum, v) => {
        const q = variantQtys[v.id] || 0;
        if (q <= 0) return sum;
        return sum + computePostEffectiveUnitPrice(post, v.priceDeltaFcfa, totalNonSampleQty, false) * q;
      }, 0);

  const avgUnitPrice =
    effectiveTotalQty > 0
      ? Math.round(totalFcfa / effectiveTotalQty)
      : computePostEffectiveUnitPrice(post, 0, post.moq, false);

  const referralPreviewDiscount = firstOrderReferralDiscountEligible
    ? computeReferralDiscountFcfa(totalFcfa, 'DROPP-REF', false)
    : 0;

  const handleAdd = () => {
    if (!orderable || !canOrder) return;
    if (isSample) {
      const sv = variantsList.find((v) => v.id === sampleVariantId) || defaultVariant;
      onAddToCart({
        postId: post.postId,
        shopId: post.shopId,
        shopName: post.shopName,
        shopCity: post.city,
        title: post.title,
        variantId: sv.id,
        variantLabel: sv.label,
        qty: 1,
        moq: post.moq,
        isSample: true,
        unitPriceFcfa: computePostEffectiveUnitPrice(post, sv.priceDeltaFcfa, 1, true),
        posterUrl: post.posterUrl,
      });
    } else {
      if (!moqSatisfied) return;
      for (const v of variantsList) {
        const q = variantQtys[v.id] || 0;
        if (q <= 0) continue;
        onAddToCart({
          postId: post.postId,
          shopId: post.shopId,
          shopName: post.shopName,
          shopCity: post.city,
          title: post.title,
          variantId: v.id,
          variantLabel: v.label,
          qty: q,
          moq: post.moq,
          isSample: false,
          unitPriceFcfa: computePostEffectiveUnitPrice(post, v.priceDeltaFcfa, totalNonSampleQty, false),
          posterUrl: post.posterUrl,
        });
      }
    }
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 2200);
  };

  return (
    <SheetWrapper
      title={t.sheets.quickOrderTitle}
      onClose={onClose}
      closeLabel={t.actions.close}
    >
      <div className="space-y-4">
        {/* Product summary */}
        <div className="flex items-center gap-3">
          <img
            src={post.posterUrl}
            alt={post.title}
            referrerPolicy="no-referrer"
            className="w-16 h-20 rounded-xl object-cover bg-black shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-[var(--dropp-muted)]">{post.shopName} · {post.city}</p>
            <h3 className="text-sm font-semibold text-[var(--dropp-text)] line-clamp-2">{post.title}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-[var(--dropp-accent)] tabular-nums">
                {formatFcfa(avgUnitPrice)}{' '}
                <span className="text-xs font-normal text-[var(--dropp-muted)]">/ {t.sheets.pcsUnit}</span>
              </span>
              {activePromoPct > 0 && (
                <span className="px-2 py-0.5 rounded bg-[#FF5A1F]/15 text-[#FF5A1F] text-[11px] font-bold">
                  -{activePromoPct}%{promoCountdown ? ` · ${promoCountdown}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        {!orderable && (
          <div className="p-3 rounded-xl bg-[#E5484D]/15 border border-[#E5484D]/40 text-xs font-semibold text-[#FCA5A5]">
            {deleted ? t.vendor.deletedTombstone : t.vendor.unavailableBadge} — commande désactivée.
          </div>
        )}

        {/* Wholesale Tiers */}
        <div>
          <p className="text-xs font-semibold text-[var(--dropp-muted)] mb-2">{t.sheets.wholesaleTiers}</p>
          <div className="grid grid-cols-3 gap-2">
            {post.tiers.map((tier, idx) => {
              const active =
                !isSample &&
                effectiveTotalQty >= tier.minQty &&
                (tier.maxQty === null || effectiveTotalQty <= tier.maxQty);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setIsSample(false);
                    setVariantQtys((prev) => {
                      const cur = Object.values(prev).reduce((s, q) => s + q, 0);
                      if (cur >= tier.minQty) return prev;
                      return {
                        ...prev,
                        [defaultVariant.id]: (prev[defaultVariant.id] || 0) + (tier.minQty - cur),
                      };
                    });
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent)]/12 text-[var(--dropp-text)]'
                      : 'border-[var(--dropp-border)] bg-[var(--dropp-surface)] text-[var(--dropp-muted)] hover:border-[var(--dropp-border-strong)]'
                  }`}
                >
                  <div className="text-[11px] text-[var(--dropp-muted)] tabular-nums">
                    {tier.maxQty ? `${tier.minQty}–${tier.maxQty}` : `${tier.minQty}+`} {t.sheets.pcsUnit}
                  </div>
                  <div className={`mt-0.5 text-xs font-bold tabular-nums ${active ? 'text-[var(--dropp-accent)]' : 'text-[var(--dropp-text)]'}`}>
                    {formatFcfa(tier.unitPriceFcfa)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Multi-variant selection */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--dropp-muted)]">{t.sheets.selectVariant}</span>
            {!isSample && (
              <span className={`font-semibold tabular-nums ${moqSatisfied ? 'text-emerald-500' : 'text-[#F5A524]'}`}>
                Total : {totalNonSampleQty} / {post.moq} {t.sheets.pcsUnit} min
              </span>
            )}
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {variantsList.map((v) => {
              const vQty = variantQtys[v.id] || 0;
              return (
                <div
                  key={v.id}
                  className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                    (isSample ? sampleVariantId === v.id : vQty > 0)
                      ? 'border-[var(--dropp-accent)] bg-[var(--dropp-accent)]/10'
                      : 'border-[var(--dropp-border)] bg-[var(--dropp-surface)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (isSample) {
                        setSampleVariantId(v.id);
                      } else if (vQty === 0) {
                        setVariantQtys((prev) => ({ ...prev, [v.id]: 1 }));
                      }
                    }}
                    className="flex items-center gap-2 min-w-0 text-left flex-1"
                  >
                    {v.colorHex && (
                      <span
                        className="w-3 h-3 rounded-full border border-black/20 dark:border-white/25 shrink-0"
                        style={{ backgroundColor: v.colorHex }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="font-medium text-[var(--dropp-text)] truncate">{v.label}</span>
                    {v.priceDeltaFcfa !== 0 && (
                      <span className="text-[11px] text-[var(--dropp-muted)] tabular-nums shrink-0">
                        {v.priceDeltaFcfa > 0 ? `+${formatFcfa(v.priceDeltaFcfa)}` : formatFcfa(v.priceDeltaFcfa)}
                      </span>
                    )}
                  </button>

                  {!isSample && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Diminuer ${v.label}`}
                        onClick={() =>
                          setVariantQtys((prev) => ({
                            ...prev,
                            [v.id]: Math.max(0, (prev[v.id] || 0) - 1),
                          }))
                        }
                        className="w-8 h-8 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] flex items-center justify-center text-[var(--dropp-text)]"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span className="w-7 text-center font-bold tabular-nums text-[var(--dropp-text)]">
                        {vQty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Augmenter ${v.label}`}
                        onClick={() =>
                          setVariantQtys((prev) => ({
                            ...prev,
                            [v.id]: (prev[v.id] || 0) + 1,
                          }))
                        }
                        className="w-8 h-8 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] flex items-center justify-center text-[var(--dropp-text)]"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Sample toggle */}
        <div className="flex items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-center gap-2.5 text-xs text-[var(--dropp-text)] cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={isSample}
              onChange={(e) => setIsSample(e.target.checked)}
              className="w-4 h-4 accent-[#FF5A1F]"
            />
            <span>{t.sheets.sampleOption}</span>
          </label>
        </div>

        {/* Total + CTA */}
        <div className="border-t border-[var(--dropp-border)] pt-4 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[var(--dropp-muted)]">{t.sheets.estimatedTotal}</span>
            <div className="text-right">
              <span className="text-lg font-bold text-[var(--dropp-text)] tabular-nums">
                {formatFcfa(Math.max(0, totalFcfa - referralPreviewDiscount))}
              </span>
              {referralPreviewDiscount > 0 && (
                <p className="text-[11px] text-emerald-500 font-semibold tabular-nums">
                  -2% parrainage (-{formatFcfa(referralPreviewDiscount)})
                </p>
              )}
            </div>
          </div>

          {!canOrder && blockedHint && (
            <p className="text-xs text-[#FCA5A5] text-center">{blockedHint}</p>
          )}

          <button
            type="button"
            onClick={handleAdd}
            disabled={!canOrder || !orderable || !moqSatisfied}
            className="w-full min-h-[48px] rounded-xl bg-[#FF5A1F] hover:bg-[#E54E19] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
          >
            {addedFeedback ? (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>{t.sheets.addedToCart}</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>{t.sheets.addToCartPreview}</span>
              </>
            )}
          </button>

          {canOrder && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCart();
              }}
              className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] hover:bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)] font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
            >
              <ShoppingBag className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
              <span>
                {t.sheets.openCartCheckout}
                {cartCount > 0 ? ` (${cartCount})` : ''}
              </span>
            </button>
          )}

          <p className="text-[11px] text-[var(--dropp-muted)] text-center">
            {t.sheets.phase2CheckoutNote}
          </p>
        </div>
      </div>
    </SheetWrapper>
  );
};

interface ShareSheetProps {
  t: DroppDictionary;
  post: FeedPost;
  onRecordShare?: (postId: string) => void;
  onClose: () => void;
}

export const ShareSheet: React.FC<ShareSheetProps> = ({ t, post, onRecordShare, onClose }) => {
  const [copied, setCopied] = useState(false);
  const directUrl = `${window.location.origin}/?post=${encodeURIComponent(post.postId)}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(directUrl);
      setCopied(true);
      onRecordShare?.(post.postId);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored in restricted frames
    }
  };

  const triggerNativeShare = async () => {
    if (navigator.share) {
      await navigator
        .share({
          title: post.title,
          text: `${post.shopName} — ${formatFcfa(post.priceFcfa)}`,
          url: directUrl,
        })
        .then(() => onRecordShare?.(post.postId))
        .catch(() => undefined);
    }
  };

  return (
    <SheetWrapper title={t.sheets.shareTitle} onClose={onClose} closeLabel={t.actions.close}>
      <div className="space-y-3">
        <p className="text-sm text-[var(--dropp-text)] font-medium">{post.title}</p>
        <div className="p-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-muted)] break-all">
          {directUrl}
        </div>
        <button
          type="button"
          onClick={copyLink}
          className="w-full min-h-[44px] rounded-xl bg-[#FF5A1F] text-white font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#E54E19] transition-colors"
        >
          {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
          <span>{copied ? t.actions.linkCopied : t.actions.copyLink}</span>
        </button>
        {typeof navigator !== 'undefined' && 'share' in navigator && (
          <button
            type="button"
            onClick={triggerNativeShare}
            className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-[var(--dropp-text)] font-medium text-sm flex items-center justify-center gap-2 hover:bg-[var(--dropp-surface-alt)] transition-colors"
          >
            <Share2 className="w-4 h-4" aria-hidden="true" />
            <span>{t.sheets.shareNative}</span>
          </button>
        )}
      </div>
    </SheetWrapper>
  );
};

interface StoryPreviewSheetProps {
  t: DroppDictionary;
  shop: ShopProfile;
  linkedPost?: FeedPost;
  canReply?: boolean;
  onReplyToShop: (shop: ShopProfile) => void;
  onOpenLinkedPost?: (post: FeedPost) => void;
  onClose: () => void;
}

export const StoryPreviewSheet: React.FC<StoryPreviewSheetProps> = ({
  t,
  shop,
  linkedPost,
  canReply = true,
  onReplyToShop,
  onOpenLinkedPost,
  onClose,
}) => (
  <SheetWrapper title={`${t.sheets.storyTitle} · ${shop.name}`} onClose={onClose} closeLabel={t.actions.close}>
    <div className="space-y-4">
      {shop.storyMediaUrl && (
        <img
          src={shop.storyMediaUrl}
          alt={shop.name}
          referrerPolicy="no-referrer"
          className="w-full h-64 object-cover rounded-2xl bg-black"
        />
      )}
      <p className="text-sm text-[var(--dropp-text)] leading-relaxed">{shop.storyPreviewText}</p>
      {linkedPost && onOpenLinkedPost && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenLinkedPost(linkedPost);
          }}
          className="w-full p-2.5 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] flex items-center gap-3 text-left transition-colors"
        >
          <img
            src={linkedPost.posterUrl}
            alt={linkedPost.title}
            referrerPolicy="no-referrer"
            className="w-12 h-14 rounded-lg object-cover shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-[var(--dropp-text)] line-clamp-1">{linkedPost.title}</div>
            <div className="text-xs font-bold text-[#FF5A1F] tabular-nums">{formatFcfa(linkedPost.priceFcfa)}</div>
          </div>
          <span className="text-xs font-semibold text-[var(--dropp-accent)] shrink-0">
            {t.market.viewProduct} →
          </span>
        </button>
      )}
      {canReply && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onReplyToShop(shop);
          }}
          className="w-full min-h-[44px] rounded-xl bg-[#FF5A1F] hover:bg-[#E54E19] text-white text-sm font-bold transition-colors"
        >
          {t.sheets.storyReplyBtn}
        </button>
      )}
    </div>
  </SheetWrapper>
);

interface CreateActionSheetProps {
  t: DroppDictionary;
  session: UserSession | null;
  onRequireAuth: () => void;
  onOpenVendorStudio: (tab?: 'publish' | 'kyc') => void;
  onOpenRfq: () => void;
  onClose: () => void;
}

export const CreateActionSheet: React.FC<CreateActionSheetProps> = ({
  t,
  session,
  onRequireAuth,
  onOpenVendorStudio,
  onOpenRfq,
  onClose,
}) => {
  const isApprovedVendor = isApprovedVendorUser(session);
  const isPendingVendor = isPendingVendorUser(session);
  const allowRfq = canCreateRfq(session);
  const allowKyc = canRequestVendorKyc(session);

  const title = isPendingVendor
    ? t.sheets.createPendingTitle
    : isApprovedVendor
    ? t.sheets.createVendorTitle
    : t.sheets.createClientTitle;

  const desc = isPendingVendor
    ? t.sheets.createPendingDesc
    : isApprovedVendor
    ? t.sheets.createVendorDesc
    : t.sheets.createClientDesc;

  return (
    <SheetWrapper title={title} onClose={onClose} closeLabel={t.actions.close}>
      <div className="space-y-3">
        <p className="text-sm text-[var(--dropp-muted)] leading-relaxed">{desc}</p>
        {!session ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onRequireAuth();
            }}
            className="w-full min-h-[48px] rounded-xl bg-[#FF5A1F] text-white text-sm font-bold hover:bg-[#E54E19] transition-colors"
          >
            {t.profile.loginCta}
          </button>
        ) : isApprovedVendor ? (
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenVendorStudio('publish');
              }}
              className="w-full min-h-[48px] rounded-xl bg-[#FF5A1F] hover:bg-[#E54E19] text-white text-sm font-bold transition-colors"
            >
              {t.sheets.openVendorStudio}
            </button>
            {allowRfq && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRfq();
                }}
                className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] hover:bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)] font-semibold text-sm transition-colors"
              >
                {t.sheets.openRfqModal}
              </button>
            )}
          </div>
        ) : isPendingVendor ? (
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenVendorStudio('kyc');
              }}
              className="w-full min-h-[48px] rounded-xl bg-[#FF5A1F] hover:bg-[#E54E19] text-white text-sm font-bold transition-colors"
            >
              {t.sheets.openKycModal}
            </button>
            {allowRfq && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRfq();
                }}
                className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] hover:bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)] font-semibold text-sm transition-colors"
              >
                {t.sheets.openRfqModal}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 pt-1">
            {allowRfq && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRfq();
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#FF5A1F] hover:bg-[#E54E19] text-white text-sm font-bold transition-colors"
              >
                {t.sheets.openRfqModal}
              </button>
            )}
            {allowKyc && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVendorStudio('kyc');
                }}
                className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] hover:bg-[var(--dropp-surface-alt)] text-[var(--dropp-text)] font-semibold text-sm transition-colors"
              >
                {t.profile.becomeVendorBtn}
              </button>
            )}
          </div>
        )}
      </div>
    </SheetWrapper>
  );
};
