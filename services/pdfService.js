// services/pdfService.js
// Generates a clean, editorial Istanbul University Alumni CV PDF using PDFKit

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const FONT_REGULAR = path.join(__dirname, '..', 'public', 'fonts', 'Arial.ttf');
const FONT_BOLD = path.join(__dirname, '..', 'public', 'fonts', 'Arial-Bold.ttf');
const IU_LOGO = path.join(__dirname, '..', 'public', 'images', 'iu-logo.png');

function safeFilename(name) {
    return String(name || 'member')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'member';
}

function streamUserCvPdf(res, { user, postedJobs = [], announcements = [] }) {
    const filename = `${safeFilename(user.name)}-CV.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 52, bottom: 52, left: 54, right: 54 },
        info: {
            Title: `${user.name} — Curriculum Vitae`,
            Author: user.name,
            Creator: 'Istanbul University Alumni Network'
        }
    });

    doc.pipe(res);

    const hasUnicodeRegular = fs.existsSync(FONT_REGULAR);
    const hasUnicodeBold = fs.existsSync(FONT_BOLD);
    if (hasUnicodeRegular) doc.registerFont('UI-Regular', FONT_REGULAR);
    if (hasUnicodeBold) doc.registerFont('UI-Bold', FONT_BOLD);

    const fontReg = hasUnicodeRegular ? 'UI-Regular' : 'Helvetica';
    const fontBold = hasUnicodeBold ? 'UI-Bold' : 'Helvetica-Bold';

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const ink = '#1d1d1f';
    const secondary = '#515154';
    const muted = '#86868b';
    const accent = '#0071e3';
    const hairline = '#e5e5ea';

    // Top Institutional Header
    const topY = doc.y;
    if (fs.existsSync(IU_LOGO)) {
        try {
            doc.image(IU_LOGO, doc.page.margins.left, topY, { width: 26, height: 26 });
        } catch (_) {}
    }

    doc.font(fontBold).fontSize(9.5).fillColor(muted)
        .text('ISTANBUL UNIVERSITY  •  ALUMNI NETWORK', doc.page.margins.left + 34, topY + 7, {
            characterSpacing: 0.8
        });

    doc.moveDown(1.4);

    // Member Name & Headline
    doc.font(fontBold).fontSize(24).fillColor(ink)
        .text(user.name || 'Alumni Member', doc.page.margins.left, doc.y);

    const roleLineParts = [];
    if (user.job_title) roleLineParts.push(user.job_title);
    else if (user.role) roleLineParts.push(user.role);
    if (user.company) roleLineParts.push(user.company);
    if (user.open_to_mentoring) roleLineParts.push('Open to Mentoring');

    if (roleLineParts.length > 0) {
        doc.moveDown(0.2);
        doc.font(fontReg).fontSize(12).fillColor(secondary)
            .text(roleLineParts.join('  •  '));
    }

    // Contact Strip
    const contactParts = [];
    if (user.email) contactParts.push(user.email);
    if (user.linkedin_url) contactParts.push(user.linkedin_url.replace(/^https?:\/\//, ''));
    if (user.github_url) contactParts.push(user.github_url.replace(/^https?:\/\//, ''));

    if (contactParts.length > 0) {
        doc.moveDown(0.45);
        doc.font(fontReg).fontSize(9.5).fillColor(accent)
            .text(contactParts.join('   |   '));
    }

    // Divider
    doc.moveDown(0.9);
    doc.moveTo(doc.page.margins.left, doc.y)
        .lineTo(doc.page.margins.left + pageWidth, doc.y)
        .strokeColor(hairline)
        .lineWidth(1)
        .stroke();
    doc.moveDown(1.0);

    function sectionHeading(label) {
        doc.font(fontBold).fontSize(9.5).fillColor(muted)
            .text(label.toUpperCase(), { characterSpacing: 1.0 });
        doc.moveDown(0.45);
    }

    // 1. Professional Summary
    sectionHeading('Professional Summary');
    const summaryText = user.bio
        ? user.bio
        : `${user.role || 'Member'} affiliated with Istanbul University${user.department ? ` (${user.department})` : ''}${user.company ? `, currently contributing at ${user.company}` : ''}.`;
    doc.font(fontReg).fontSize(10.5).fillColor(ink)
        .text(summaryText, { lineGap: 4 });
    doc.moveDown(1.2);

    // 2. Education
    sectionHeading('Education');
    doc.font(fontBold).fontSize(11.5).fillColor(ink)
        .text('Istanbul University');
    const eduMeta = [
        user.department || 'General Studies',
        user.graduation_year ? `Class of ${user.graduation_year}` : null,
        user.role ? `Status: ${user.role}` : null
    ].filter(Boolean).join('  •  ');
    doc.moveDown(0.15);
    doc.font(fontReg).fontSize(10.5).fillColor(secondary)
        .text(eduMeta);
    doc.moveDown(1.2);

    // 3. Experience / Current Role
    if (user.company || user.job_title) {
        sectionHeading('Current Role');
        doc.font(fontBold).fontSize(11.5).fillColor(ink)
            .text(user.job_title || (user.role === 'Student' ? 'Student Member' : 'Alumni Professional'));
        if (user.company) {
            doc.moveDown(0.15);
            doc.font(fontReg).fontSize(10.5).fillColor(secondary)
                .text(user.company);
        }
        doc.moveDown(1.2);
    }

    // 4. Community Contributions (Published Jobs / Announcements)
    const activeJobs = (postedJobs || []).slice(0, 4);
    const activeNotices = (announcements || []).slice(0, 3);

    if (activeJobs.length > 0 || activeNotices.length > 0) {
        sectionHeading('Alumni Network Contributions');
        activeJobs.forEach(job => {
            doc.font(fontBold).fontSize(10.5).fillColor(ink)
                .text(`•  ${job.title}`, { continued: true });
            doc.font(fontReg).fillColor(secondary)
                .text(` — ${job.company}${job.location ? ` (${job.location})` : ''}`);
            doc.moveDown(0.25);
        });
        activeNotices.forEach(ann => {
            doc.font(fontBold).fontSize(10.5).fillColor(ink)
                .text(`•  ${ann.title}`, { continued: true });
            doc.font(fontReg).fillColor(secondary)
                .text(` — ${ann.category || 'Notice'}`);
            doc.moveDown(0.25);
        });
        doc.moveDown(0.8);
    }

    // Footer
    const footerY = doc.page.height - doc.page.margins.bottom - 14;
    doc.moveTo(doc.page.margins.left, footerY - 8)
        .lineTo(doc.page.margins.left + pageWidth, footerY - 8)
        .strokeColor(hairline)
        .lineWidth(0.75)
        .stroke();

    const dateStr = new Date().toISOString().slice(0, 10);
    doc.font(fontReg).fontSize(8.5).fillColor(muted)
        .text(`Generated via Istanbul University Alumni Network  •  ${dateStr}`, doc.page.margins.left, footerY, {
            width: pageWidth,
            align: 'center'
        });

    doc.end();
}

module.exports = {
    streamUserCvPdf
};
