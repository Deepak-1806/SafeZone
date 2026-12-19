import React, { useState } from 'react';
import {
  CloudUpload,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Send,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useSafeZone, type ContactInput } from '../context/SafeZoneContext';
import { CHECK_IN_TEMPLATES, RELATIONSHIP_OPTIONS } from '../lib/constants';
import type { EmergencyContact } from '../lib/types';
import {
  buildSafePhoneHref,
  buildSmsHref,
  buildWhatsAppHref,
  extractIndianDigits,
  formatDisplayPhone,
  formatIndianPhone,
  normalizeIndianPhoneDigits,
  SCHEMA_LIMITS,
  validateContactInput,
  validateIndianPhoneDigits,
} from '../lib/validation';

const EMPTY_FORM: ContactInput = {
  name: '',
  relationship: 'Family',
  phone: '',
  email: '',
  isPrimary: false,
  notes: '',
};

interface ContactsViewProps {
  onOpenAuth: () => void;
}

export function ContactsView({ onOpenAuth }: ContactsViewProps) {
  const {
    user,
    isGuestMode,
    contacts,
    addContact,
    updateContact,
    setPrimaryContact,
    deleteContact,
    sendCheckIn,
    buildShareMessage,
    localContactsPendingSync,
    openMigrationPrompt,
  } = useSafeZone();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ContactInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [phoneHint, setPhoneHint] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [checkInText, setCheckInText] = useState<string>(CHECK_IN_TEMPLATES[0]);
  const [sendingCheckIn, setSendingCheckIn] = useState(false);

  const openAddForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setPhoneHint(null);
    setFormOpen(true);
  };

  const openEditForm = (contact: EmergencyContact) => {
    setEditingId(contact.id);
    setForm({
      name: contact.name,
      relationship: contact.relationship,
      phone: extractIndianDigits(contact.phone),
      email: contact.email,
      isPrimary: contact.isPrimary,
      notes: contact.notes,
    });
    setFormError(null);
    setPhoneHint(null);
    setFormOpen(true);
  };

  const handlePhoneChange = (rawValue: string) => {
    const { digits, strippedPrefix } = normalizeIndianPhoneDigits(rawValue);
    setForm((prev) => ({ ...prev, phone: digits }));
    if (formError) setFormError(null);
    if (strippedPrefix) {
      setPhoneHint('+91 is already included — only enter the 10-digit mobile number.');
    } else if (rawValue.replace(/\D/g, '').length > 10) {
      setPhoneHint('Only 10 digits are allowed after +91.');
    } else {
      setPhoneHint(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digitsError = validateIndianPhoneDigits(form.phone);
    if (digitsError) {
      setFormError(digitsError);
      return;
    }
    const formattedPhone = formatIndianPhone(form.phone);
    const payload: ContactInput = {
      ...form,
      phone: formattedPhone,
    };
    const validationError = validateContactInput(payload);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editingId) {
        await updateContact(editingId, payload);
      } else {
        await addContact(payload);
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      setPhoneHint(null);
    } finally {
      setSaving(false);
    }
  };

  const handleSendCheckIn = async () => {
    if (!checkInText.trim()) return;
    setSendingCheckIn(true);
    try {
      await sendCheckIn(checkInText.trim());
    } finally {
      setSendingCheckIn(false);
    }
  };

  const smsAllPhones = contacts.map((c) => c.phone);
  const liveMessage = buildShareMessage(checkInText);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
            Emergency Contacts
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Trusted people you can call, text, or share your live location link with in seconds.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddForm}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors min-h-[44px] cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Contact
        </button>
      </div>

      {/* Sync status / local migration prompts */}
      {!user && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-sm text-slate-700">
            {isGuestMode
              ? 'Guest Mode: contacts are saved on this device and survive page refreshes. Sign in to sync across devices.'
              : 'Contacts are saved on this device and survive page refreshes. Sign in to back them up and sync across devices.'}
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="text-sm font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign in to sync
          </button>
        </div>
      )}

      {user && localContactsPendingSync > 0 && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-sm text-teal-900">
            Found {localContactsPendingSync} guest contact{localContactsPendingSync === 1 ? '' : 's'} saved locally on this device. Review before transferring to your account.
          </p>
          <button
            type="button"
            onClick={openMigrationPrompt}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
          >
            <CloudUpload className="w-4 h-4" />
            Review &amp; Transfer
          </button>
        </div>
      )}

      {/* Add / Edit Contact Panel */}
      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">
              {editingId ? 'Edit contact' : 'Add trusted contact'}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Close form"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {formError && (
            <div className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Full name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. Priya Sharma"
                className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="contact-relationship" className="block text-xs font-medium text-slate-700 mb-1.5">
                Relationship
              </label>
              <select
                id="contact-relationship"
                value={form.relationship}
                onChange={(e) => setForm((prev) => ({ ...prev, relationship: e.target.value }))}
                className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 bg-white min-h-[44px]"
              >
                {RELATIONSHIP_OPTIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="contact-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                Phone number (India +91)
              </label>
              <div className="flex items-stretch rounded-lg border border-slate-300 bg-white overflow-hidden focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/20">
                <span
                  aria-hidden="true"
                  className="inline-flex items-center px-3.5 bg-slate-100 border-r border-slate-300 text-sm font-mono font-semibold text-slate-800 select-none shrink-0"
                >
                  +91
                </span>
                <input
                  id="contact-phone"
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={14}
                  value={form.phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  placeholder="9876543210"
                  aria-describedby="contact-phone-help"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white focus:outline-none min-h-[44px]"
                />
              </div>
              <div id="contact-phone-help" className="flex items-center justify-between gap-2 mt-1 text-[11px]">
                <span className={phoneHint ? 'text-amber-700' : 'text-slate-500'}>
                  {phoneHint || 'Enter exactly 10 digits. Saved as +91 XXXXXXXXXX.'}
                </span>
                <span
                  className={`font-mono tabular-nums shrink-0 ${
                    form.phone.length === 10 ? 'text-teal-700 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {form.phone.length}/10
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="contact-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Email address (optional)
              </label>
              <input
                id="contact-email"
                type="email"
                maxLength={SCHEMA_LIMITS.EMAIL_MAX}
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="name@example.com"
                className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 min-h-[44px]"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="contact-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                Notes (optional)
              </label>
              <input
                id="contact-notes"
                type="text"
                maxLength={SCHEMA_LIMITS.NOTES_MAX}
                value={form.notes}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder="e.g. Lives 10 minutes away, has spare keys"
                className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 min-h-[44px]"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isPrimary}
              onChange={(e) => setForm((prev) => ({ ...prev, isPrimary: e.target.checked }))}
              className="w-4 h-4 accent-slate-900 rounded"
            />
            Mark as primary emergency contact
          </label>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors min-h-[44px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors min-h-[44px] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Contact'}
            </button>
          </div>
        </form>
      )}

      {/* Contacts List */}
      {contacts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-4">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            No emergency contacts yet
          </h2>
          <p className="text-sm text-slate-500 max-w-sm mx-auto mt-1.5 mb-6 leading-relaxed">
            Add at least one trusted family member or friend so SOS alerts can prepare one-tap calls and location messages.
          </p>
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors min-h-[44px] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add First Contact
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          {contacts.map((contact) => {
            const singleMsg = buildShareMessage();
            return (
              <div
                key={contact.id}
                className="p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:bg-slate-50/60 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      {contact.name}
                    </h3>
                    {contact.isPrimary && (
                      <span
                        title="Primary contact"
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700"
                      >
                        <Star className="w-3.5 h-3.5 fill-teal-600 text-teal-600" />
                        Primary
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                    <span>{contact.relationship}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatDisplayPhone(contact.phone)}</span>
                    {contact.email && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{contact.email}</span>
                      </>
                    )}
                  </div>
                  {contact.notes && (
                    <p className="text-xs text-slate-600 mt-1.5">{contact.notes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!contact.isPrimary && (
                    <button
                      type="button"
                      onClick={() => void setPrimaryContact(contact.id)}
                      aria-label={`Set ${contact.name} as primary contact`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:border-teal-300 hover:text-teal-800 hover:bg-teal-50/60 transition-colors min-h-[40px] cursor-pointer"
                    >
                      <Star className="w-3.5 h-3.5" />
                      Make Primary
                    </button>
                  )}
                  <a
                    href={buildSafePhoneHref(contact.phone)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors min-h-[40px]"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call
                  </a>
                  <a
                    href={buildSmsHref([contact.phone], singleMsg)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 transition-colors min-h-[40px]"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    SMS
                  </a>
                  <a
                    href={buildWhatsAppHref(contact.phone, singleMsg)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 transition-colors min-h-[40px]"
                  >
                    WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => openEditForm(contact)}
                    aria-label={`Edit ${contact.name}`}
                    className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteContact(contact.id)}
                    aria-label={`Remove ${contact.name}`}
                    className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Safety Check-In Broadcast */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Quick safety check-in
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Log a check-in and open a prefilled message with your location for all saved contacts.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {CHECK_IN_TEMPLATES.map((tpl) => (
            <button
              key={tpl}
              type="button"
              onClick={() => setCheckInText(tpl)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                checkInText === tpl
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tpl}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={checkInText}
            onChange={(e) => setCheckInText(e.target.value)}
            maxLength={SCHEMA_LIMITS.SOS_MESSAGE_MAX}
            className="flex-1 border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 min-h-[44px]"
            placeholder="Write a check-in message..."
          />
          <button
            type="button"
            disabled={sendingCheckIn || !checkInText.trim()}
            onClick={() => void handleSendCheckIn()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors min-h-[44px] cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            Log Check-In
          </button>
          {smsAllPhones.length > 0 && (
            <a
              href={buildSmsHref(smsAllPhones, liveMessage)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-medium hover:bg-slate-50 transition-colors min-h-[44px] whitespace-nowrap"
            >
              <MessageSquare className="w-4 h-4" />
              SMS All
            </a>
          )}
        </div>
      </section>
    </div>
  );
}
