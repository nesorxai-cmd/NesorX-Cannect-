import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFollowUpMessageFallback,
  generateEmailSignatureHtml,
  leadsToCsv,
  parseBulkCardsCsv,
  qualifyLeadHeuristic,
} from './crmLogic';
import type { CrmLead, DigitalCard } from '../types';

test('qualifyLeadHeuristic scores high-intent callback leads as hot with 2h follow-up', () => {
  const baseMs = Date.parse('2026-12-01T10:00:00.000Z');
  const q = qualifyLeadHeuristic(
    {
      name: 'Vikram Singh',
      company: 'Apex Corp',
      jobTitle: 'Founder & CEO',
      phone: '9876543210',
      email: 'vikram@apex.in',
      source: 'callback',
      message: 'Urgent quote needed for bulk NFC cards today',
    },
    baseMs,
  );
  assert.equal(q.temperature, 'hot');
  assert.ok(q.leadScore >= 80);
  assert.ok(q.tags.includes('Callback'));
  assert.ok(q.tags.includes('Decision Maker'));
  assert.equal(q.followUpDueAt, '2026-12-01T12:00:00.000Z');
});

test('qualifyLeadHeuristic scores minimal info inquiry as cold with 72h follow-up', () => {
  const baseMs = Date.parse('2026-12-01T10:00:00.000Z');
  const q = qualifyLeadHeuristic({ name: 'Anon', phone: '12345', message: 'hi' }, baseMs);
  assert.equal(q.temperature, 'cold');
  assert.equal(q.followUpDueAt, '2026-12-04T10:00:00.000Z');
});

test('leadsToCsv includes UTF-8 BOM and neutralizes Excel formula injection', () => {
  const lead: CrmLead = {
    id: 'lead_1',
    ownerId: 'u1',
    source: 'manual',
    name: '=SUM(A1:A2)',
    phone: '+91 9876543210',
    category: 'Client',
    tags: ['Hot Lead'],
    stage: 'qualified',
    temperature: 'hot',
    leadScore: 85,
    dealValueInr: 15000,
    whatsappClicks: 2,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
  const csv = leadsToCsv([lead]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes(`"'=SUM(A1:A2)"`));
  assert.ok(csv.includes('"15000"'));
});

test('parseBulkCardsCsv parses quoted headers and rows safely', () => {
  const csv = [
    'Full Name,Job Title,Department,Phone,Email,Business',
    '"Aarav Mehta","Sales Lead","North Sales","9876543210","aarav@acme.in","Acme Pvt Ltd"',
    '"Neha Verma","HR Manager","People","9811122233","neha@acme.in","Acme Pvt Ltd"',
  ].join('\n');
  const rows = parseBulkCardsCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].fullName, 'Aarav Mehta');
  assert.equal(rows[0].department, 'North Sales');
  assert.equal(rows[1].email, 'neha@acme.in');
});

test('buildFollowUpMessageFallback supports Hindi, Hinglish, and English', () => {
  const lead = { name: 'Riya Sharma', company: 'Aura', message: 'Bridal price', category: 'Client' };
  const hi = buildFollowUpMessageFallback(lead, 'NesorX', 'whatsapp', 'hi');
  const hg = buildFollowUpMessageFallback(lead, 'NesorX', 'whatsapp', 'hinglish');
  const em = buildFollowUpMessageFallback(lead, 'NesorX', 'email', 'en');
  assert.ok(hi.body.includes('नमस्ते Riya जी'));
  assert.ok(hg.body.includes('Riya'));
  assert.ok(em.subject && em.subject.includes('NesorX'));
});

test('generateEmailSignatureHtml escapes HTML and embeds safe links', () => {
  const card = {
    id: 'c1',
    ownerId: 'u1',
    slug: 'riya-aura',
    title: 'Riya Card',
    status: 'published',
    isPublic: true,
    templateId: 'orange-tech',
    language: 'en',
    profile: { fullName: 'Riya <script>', jobTitle: 'Founder', bio: '' },
    business: { businessName: 'Aura Salon', category: 'individual', address: 'Delhi' },
    contact: { phone: '9876543210', whatsapp: '9876543210', email: 'riya@aura.in', website: 'javascript:alert(1)' },
    socialLinks: [],
    sections: [],
    theme: {
      backgroundColor: '#000',
      surfaceColor: '#111',
      textColor: '#fff',
      accentColor: '#FF4D00',
      borderRadius: 'lg',
      buttonStyle: 'solid',
      fontScale: 'standard',
    },
    version: 1,
    versions: [],
    createdAt: '',
    updatedAt: '',
  } as DigitalCard;
  const html = generateEmailSignatureHtml(card, { showWhatsApp: true, showCardLink: true });
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('https://wa.me/919876543210'));
  assert.ok(html.includes('/card/riya-aura'));
});
