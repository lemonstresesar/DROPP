import React, { useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Plus,
  ShoppingBag,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import type { MarketplaceCategory, RfqOffer, RfqRequest, UserSession } from '../types/dropp';
import { formatFcfa } from '../utils/formatters';
import { uploadSignedMediaWithProgress } from '../utils/cloudinary';
import { canBuy, canCreateRfq, canRespondToRfq } from '../utils/permissions';

interface RfqModalProps {
  t: DroppDictionary;
  session: UserSession | null;
  rfqs: RfqRequest[];
  onRequireAuth: () => void;
  onCreateRfq: (payload: {
    title: string;
    description: string;
    category: MarketplaceCategory;
    quantity: number;
    budgetFcfa: number;
    deadlineDays: number;
    city: string;
    photoUrl?: string;
    photoUrls?: string[];
    isMixedLot?: boolean;
    supplySource?: 'local_48h' | 'import_container' | 'any';
  }) => Promise<void>;
  onSubmitOffer: (
    rfqId: string,
    unitPriceFcfa: number,
    deliveryDays: number,
    message: string
  ) => Promise<void>;
  onAcceptOffer: (rfqId: string, offerId: string) => Promise<void>;
  onOpenCart: () => void;
  onClose: () => void;
}

const CATEGORIES: MarketplaceCategory[] = [
  'Mode',
  'Électronique',
  'Beauté',
  'Alimentation',
  'Maison',
  'Autre',
];

export const RfqModal: React.FC<RfqModalProps> = ({
  t,
  session,
  rfqs,
  onRequireAuth,
  onCreateRfq,
  onSubmitOffer,
  onAcceptOffer,
  onOpenCart,
  onClose,
}) => {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [submittingRfq, setSubmittingRfq] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<MarketplaceCategory>('Mode');
  const [quantity, setQuantity] = useState('50');
  const [budgetFcfa, setBudgetFcfa] = useState('250000');
  const [deadlineDays, setDeadlineDays] = useState('7');
  const [city, setCity] = useState(session?.city || 'Douala');
  const [supplySource, setSupplySource] = useState<'any' | 'local_48h' | 'import_container'>('any');
  const [isMixedLot, setIsMixedLot] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [formError, setFormError] = useState('');

  // Vendor quote drafts keyed by rfqId
  const [activeOfferRfqId, setActiveOfferRfqId] = useState<string | null>(null);
  const [offerPrice, setOfferPrice] = useState('');
  const [offerDays, setOfferDays] = useState('3');
  const [offerMsg, setOfferMsg] = useState('');
  const [submittingOfferId, setSubmittingOfferId] = useState<string | null>(null);
  const [acceptingOfferId, setAcceptingOfferId] = useState<string | null>(null);

  const allowCreate = !session || canCreateRfq(session);
  const allowVendorOffer = canRespondToRfq(session);
  const isFrench = t.nav.feed === 'Accueil';

  const handleOpenCreate = () => {
    if (!session) {
      onRequireAuth();
      return;
    }
    if (!canCreateRfq(session)) return;
    setShowCreateForm((v) => !v);
    setFormError('');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 3);
    e.target.value = '';
    if (files.length === 0) return;
    setUploadingPhoto(true);
    setFormError('');
    const uploaded: string[] = [];
    for (const file of files) {
      const res = await uploadSignedMediaWithProgress(file, 'image', 'rfq');
      if (!res.ok) {
        setFormError(res.error || t.vendor.cloudinaryRequiredError);
        break;
      }
      uploaded.push(res.url);
    }
    if (uploaded.length > 0) {
      setPhotoUrls((prev) => [...prev, ...uploaded].slice(0, 3));
    }
    setUploadingPhoto(false);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      onRequireAuth();
      return;
    }
    if (!title.trim() || !description.trim()) {
      setFormError(isFrench ? 'Renseignez le produit et les détails.' : 'Enter product name and details.');
      return;
    }
    const qty = Math.max(1, Math.round(Number(quantity) || 0));
    const budget = Math.max(500, Math.round(Number(budgetFcfa) || 0));
    const deadline = Math.max(1, Math.round(Number(deadlineDays) || 7));
    setSubmittingRfq(true);
    setFormError('');
    try {
      await onCreateRfq({
        title: title.trim(),
        description: description.trim(),
        category,
        quantity: qty,
        budgetFcfa: budget,
        deadlineDays: deadline,
        city: city.trim() || 'Douala',
        photoUrl: photoUrls[0],
        photoUrls: photoUrls.length > 0 ? photoUrls : undefined,
        isMixedLot,
        supplySource,
      });
      setTitle('');
      setDescription('');
      setQuantity('50');
      setBudgetFcfa('250000');
      setDeadlineDays('7');
      setIsMixedLot(false);
      setSupplySource('any');
      setPhotoUrls([]);
      setShowCreateForm(false);
    } finally {
      setSubmittingRfq(false);
    }
  };

  const handleOfferSubmit = async (e: React.FormEvent, rfqId: string) => {
    e.preventDefault();
    if (!session || !allowVendorOffer) return;
    const unitPrice = Math.max(100, Math.round(Number(offerPrice) || 0));
    const days = Math.max(1, Math.round(Number(offerDays) || 1));
    if (!offerMsg.trim() || unitPrice < 100) return;
    setSubmittingOfferId(rfqId);
    try {
      await onSubmitOffer(rfqId, unitPrice, days, offerMsg.trim());
      setActiveOfferRfqId(null);
      setOfferPrice('');
      setOfferDays('3');
      setOfferMsg('');
    } finally {
      setSubmittingOfferId(null);
    }
  };

  const handleAccept = async (rfqId: string, offerId: string) => {
    if (!session) {
      onRequireAuth();
      return;
    }
    setAcceptingOfferId(offerId);
    try {
      await onAcceptOffer(rfqId, offerId);
      onOpenCart();
    } finally {
      setAcceptingOfferId(null);
    }
  };

  const getOfferComparisonMeta = (offers: RfqOffer[]) => {
    if (offers.length === 0) return { minPrice: Infinity, minDays: Infinity };
    let minPrice = Infinity;
    let minDays = Infinity;
    for (const o of offers) {
      if (o.unitPriceFcfa < minPrice) minPrice = o.unitPriceFcfa;
      if (o.deliveryDays < minDays) minDays = o.deliveryDays;
    }
    return { minPrice, minDays };
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.rfq.title}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[var(--dropp-elevated)] border border-[var(--dropp-border)] rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--dropp-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-[var(--dropp-accent)] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--dropp-text)] truncate">{t.rfq.title}</h2>
              <p className="text-xs text-[var(--dropp-muted)] truncate">{t.rfq.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {allowCreate && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showCreateForm ? t.actions.cancel : t.rfq.createBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.actions.close}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[var(--dropp-muted)] hover:text-[var(--dropp-text)]"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {showCreateForm && session && (
            <form
              onSubmit={handleCreateSubmit}
              className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs text-[var(--dropp-muted)] space-y-1 sm:col-span-2">
                  <span>{t.rfq.formTitleLabel}</span>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={isFrench ? 'Ex : 100 cartons savon karité' : 'e.g., 100 cartons shea soap'}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-sm text-[var(--dropp-text)]"
                  />
                </label>

                <label className="text-xs text-[var(--dropp-muted)] space-y-1 sm:col-span-2">
                  <span>{t.rfq.formDescLabel}</span>
                  <textarea
                    rows={2}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full p-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  />
                </label>

                <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>{isFrench ? 'Catégorie' : 'Category'}</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MarketplaceCategory)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>{t.auth.cityLabel}</span>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  >
                    <option value="Douala">Douala</option>
                    <option value="Yaoundé">Yaoundé</option>
                    <option value="Bafoussam">Bafoussam</option>
                    <option value="Garoua">Garoua</option>
                    <option value="Bamenda">Bamenda</option>
                  </select>
                </label>

                <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>{t.rfq.formQtyLabel}</span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  />
                </label>

                <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>{t.rfq.formBudgetLabel}</span>
                  <input
                    type="number"
                    min={500}
                    required
                    value={budgetFcfa}
                    onChange={(e) => setBudgetFcfa(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  />
                </label>

                <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>{t.rfq.formDeadlineLabel}</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    required
                    value={deadlineDays}
                    onChange={(e) => setDeadlineDays(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  />
                </label>

                <label className="text-xs text-[var(--dropp-muted)] space-y-1">
                  <span>{isFrench ? 'Source souhaitée' : 'Supply source'}</span>
                  <select
                    value={supplySource}
                    onChange={(e) =>
                      setSupplySource(e.target.value as 'any' | 'local_48h' | 'import_container')
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                  >
                    <option value="any">{isFrench ? 'Indifférent' : 'Any'}</option>
                    <option value="local_48h">{isFrench ? 'Stock local (48 h)' : 'Local stock (48h)'}</option>
                    <option value="import_container">{isFrench ? 'Arrivage conteneur' : 'Container import'}</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--dropp-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMixedLot}
                    onChange={(e) => setIsMixedLot(e.target.checked)}
                    className="w-4 h-4 accent-[var(--dropp-accent)]"
                  />
                  <span>{isFrench ? 'Lot panaché / assortiment' : 'Mixed assortment lot'}</span>
                </label>

                <label className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)] inline-flex items-center gap-1.5 cursor-pointer">
                  {uploadingPhoto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[var(--dropp-accent)]" aria-hidden="true" />
                  )}
                  <span>{t.rfq.formPhotoLabel}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadingPhoto}
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              {photoUrls.length > 0 && (
                <div className="flex gap-2">
                  {photoUrls.map((url, idx) => (
                    <img
                      key={idx}
                      src={url}
                      alt=""
                      className="w-14 h-14 rounded-lg object-cover border border-[var(--dropp-border)]"
                    />
                  ))}
                </div>
              )}

              {formError && (
                <p className="text-xs font-semibold text-[#B42328] dark:text-[#FCA5A5]">{formError}</p>
              )}

              <button
                type="submit"
                disabled={submittingRfq || uploadingPhoto}
                className="w-full min-h-[44px] rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-bold disabled:opacity-50"
              >
                {submittingRfq ? t.cart.processingBtn : t.rfq.submitRfqBtn}
              </button>
            </form>
          )}

          {rfqs.length === 0 ? (
            <div className="py-14 text-center text-sm text-[var(--dropp-muted)]">
              {t.rfq.noRfqs}
            </div>
          ) : (
            <div className="space-y-3.5">
              {rfqs.map((rfq) => {
                const { minPrice, minDays } = getOfferComparisonMeta(rfq.offers);
                const isBuyerOwner = Boolean(session && session.uid === rfq.buyerId);
                const isOpen = rfq.status === 'open';
                const canReplyThis =
                  allowVendorOffer && isOpen && session?.uid !== rfq.buyerId;
                const alreadyQuoted = Boolean(
                  session?.shopId && rfq.offers.some((o) => o.shopId === session.shopId)
                );

                return (
                  <article
                    key={rfq.rfqId}
                    className="p-4 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-mono text-[var(--dropp-muted)]">
                            {rfq.rfqId}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              isOpen
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-[var(--dropp-accent)]/15 text-[var(--dropp-accent)]'
                            }`}
                          >
                            {isOpen ? t.rfq.statusOpen : t.rfq.statusAwarded}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-[10px] text-[var(--dropp-muted)]">
                            {rfq.category} · {rfq.city}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-[var(--dropp-text)]">{rfq.title}</h3>
                        <p className="text-xs text-[var(--dropp-muted)] leading-relaxed">
                          {rfq.description}
                        </p>
                      </div>
                      {rfq.photoUrl && (
                        <img
                          src={rfq.photoUrl}
                          alt={rfq.title}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-xl object-cover border border-[var(--dropp-border)] shrink-0"
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--dropp-muted)] tabular-nums">
                      <span>
                        <strong className="text-[var(--dropp-text)]">{rfq.quantity}</strong>{' '}
                        {t.sheets.pcsUnit}
                      </span>
                      <span>·</span>
                      <span>
                        {isFrench ? 'Budget cible :' : 'Target budget:'}{' '}
                        <strong className="text-[var(--dropp-accent)]">
                          {formatFcfa(rfq.budgetFcfa)}
                        </strong>
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        {rfq.deadlineDays} {isFrench ? 'jours' : 'days'}
                      </span>
                      <span>·</span>
                      <span>
                        {rfq.offers.length} {t.rfq.offersCountLabel}
                      </span>
                    </div>

                    {/* Offers List */}
                    {rfq.offers.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-[var(--dropp-border)]">
                        {rfq.offers.map((o) => {
                          const isCheapest = rfq.offers.length > 1 && o.unitPriceFcfa === minPrice;
                          const isFastest = rfq.offers.length > 1 && o.deliveryDays === minDays;
                          const canAcceptThis =
                            isBuyerOwner &&
                            isOpen &&
                            o.status === 'pending' &&
                            canBuy(session);

                          return (
                            <div
                              key={o.offerId}
                              className={`p-3 rounded-xl border space-y-2 ${
                                o.status === 'accepted'
                                  ? 'bg-emerald-500/10 border-emerald-500/40'
                                  : 'bg-[var(--dropp-bg)] border-[var(--dropp-border)]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-[var(--dropp-text)]">
                                    {o.shopName}
                                  </span>
                                  {o.shopCertified && (
                                    <BadgeCheck
                                      className="w-3.5 h-3.5 text-[var(--dropp-accent)]"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {isCheapest && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-bold inline-flex items-center gap-0.5">
                                      <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                      {isFrench ? 'Moins cher' : 'Lowest price'}
                                    </span>
                                  )}
                                  {isFastest && (
                                    <span className="px-1.5 py-0.5 rounded bg-[var(--dropp-accent-soft)] text-[var(--dropp-accent)] text-[10px] font-bold">
                                      {isFrench ? 'Plus rapide' : 'Fastest'}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-bold text-[var(--dropp-accent)] tabular-nums">
                                  {formatFcfa(o.unitPriceFcfa)} / {t.sheets.pcsUnit} · {o.deliveryDays}j
                                </div>
                              </div>

                              <p className="text-xs text-[var(--dropp-muted)]">{o.message}</p>

                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-[var(--dropp-muted)]">
                                  {o.status === 'accepted'
                                    ? t.messages.offerAccepted
                                    : o.status === 'declined'
                                      ? t.messages.offerDeclined
                                      : t.messages.offerPending}
                                </span>

                                {canAcceptThis && (
                                  <button
                                    type="button"
                                    disabled={acceptingOfferId === o.offerId}
                                    onClick={() => handleAccept(rfq.rfqId, o.offerId)}
                                    className="min-h-[36px] px-3 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                                  >
                                    {acceptingOfferId === o.offerId ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                                    )}
                                    <span>{t.rfq.acceptOfferBtn}</span>
                                  </button>
                                )}

                                {o.status === 'accepted' && isBuyerOwner && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-500">
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{t.rfq.statusAwarded}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Vendor Offer Submission */}
                    {canReplyThis && (
                      <div className="pt-1">
                        {activeOfferRfqId === rfq.rfqId ? (
                          <form
                            onSubmit={(e) => handleOfferSubmit(e, rfq.rfqId)}
                            className="p-3 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border-strong)] space-y-2.5"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <label className="text-[11px] text-[var(--dropp-muted)] space-y-1">
                                <span>{t.rfq.offerPriceLabel}</span>
                                <input
                                  type="number"
                                  min={100}
                                  required
                                  value={offerPrice}
                                  onChange={(e) => setOfferPrice(e.target.value)}
                                  placeholder="2200"
                                  className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                                />
                              </label>
                              <label className="text-[11px] text-[var(--dropp-muted)] space-y-1">
                                <span>{t.rfq.offerDaysLabel}</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={90}
                                  required
                                  value={offerDays}
                                  onChange={(e) => setOfferDays(e.target.value)}
                                  className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                                />
                              </label>
                            </div>
                            <input
                              type="text"
                              required
                              value={offerMsg}
                              onChange={(e) => setOfferMsg(e.target.value)}
                              placeholder={t.rfq.offerMsgLabel}
                              className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--dropp-input)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-text)]"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="submit"
                                disabled={submittingOfferId === rfq.rfqId}
                                className="min-h-[38px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] text-[var(--dropp-cta-text)] text-xs font-bold disabled:opacity-50"
                              >
                                {t.actions.submit}
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveOfferRfqId(null)}
                                className="min-h-[38px] px-3 rounded-xl bg-[var(--dropp-surface)] border border-[var(--dropp-border)] text-xs text-[var(--dropp-muted)]"
                              >
                                {t.actions.cancel}
                              </button>
                            </div>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveOfferRfqId(rfq.rfqId);
                              setOfferPrice(String(Math.max(500, Math.round(rfq.budgetFcfa / Math.max(1, rfq.quantity)))));
                            }}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border-strong)] hover:border-[var(--dropp-accent)] text-xs font-semibold text-[var(--dropp-text)]"
                          >
                            {alreadyQuoted
                              ? isFrench
                                ? 'Envoyer une autre offre'
                                : 'Submit another offer'
                              : t.rfq.submitOfferBtn}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
