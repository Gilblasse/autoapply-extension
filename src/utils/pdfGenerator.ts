/**
 * PDF Generator
 *
 * Generates PDF files from tailored resumes and cover letters
 * using jsPDF.
 */

import type { StructuredResume } from '@/types';

/**
 * Generate a PDF resume from structured data.
 */
export async function generateResumePdf(resume: StructuredResume): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  let y = 20;

  const addText = (text: string, fontSize: number, isBold: boolean = false) => {
    doc.setFontSize(fontSize);
    if (isBold) {
      doc.setFont('helvetica', 'bold');
    } else {
      doc.setFont('helvetica', 'normal');
    }

    const lines = doc.splitTextToSize(text, contentWidth);
    for (const line of lines) {
      if (y > 280) {
        doc.addPage();
        y = 20;
      }
      doc.text(line, margin, y);
      y += fontSize * 0.4 + 1;
    }
  };

  const addSection = (title: string) => {
    y += 4;
    if (y > 270) { doc.addPage(); y = 20; }
    doc.setDrawColor(100, 102, 241); // Primary color
    doc.setLineWidth(0.5);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;
    addText(title.toUpperCase(), 11, true);
    y += 2;
  };

  // Header
  addText(resume.name, 18, true);
  y += 1;

  const contactParts = [resume.email, resume.phone, resume.location].filter(Boolean);
  addText(contactParts.join(' | '), 9);

  if (resume.linkedinUrl) {
    addText(resume.linkedinUrl, 8);
  }
  y += 2;

  // Summary
  if (resume.summary) {
    addSection('Professional Summary');
    addText(resume.summary, 10);
  }

  // Experience
  if (resume.experience.length > 0) {
    addSection('Experience');
    for (const exp of resume.experience) {
      addText(`${exp.title}`, 10, true);
      addText(`${exp.company} | ${exp.location} | ${exp.startDate} – ${exp.current ? 'Present' : exp.endDate}`, 9);
      y += 1;
      for (const bullet of exp.bullets) {
        addText(`• ${bullet}`, 9);
      }
      y += 3;
    }
  }

  // Education
  if (resume.education.length > 0) {
    addSection('Education');
    for (const edu of resume.education) {
      addText(`${edu.degree} in ${edu.field}`, 10, true);
      addText(`${edu.institution} | ${edu.startDate} – ${edu.endDate}${edu.gpa ? ` | GPA: ${edu.gpa}` : ''}`, 9);
      if (edu.honors.length > 0) {
        addText(`Honors: ${edu.honors.join(', ')}`, 9);
      }
      y += 3;
    }
  }

  // Skills
  const allSkills = [
    ...resume.skills.technical,
    ...resume.skills.frameworks,
    ...resume.skills.tools,
  ];
  if (allSkills.length > 0) {
    addSection('Skills');
    addText(allSkills.join(' • '), 9);
  }

  // Certifications
  if (resume.certifications.length > 0) {
    addSection('Certifications');
    for (const cert of resume.certifications) {
      addText(`${cert.name} — ${cert.issuer} (${cert.date})`, 9);
    }
  }

  return doc.output('blob');
}

/**
 * Generate a PDF cover letter.
 */
export async function generateCoverLetterPdf(
  coverLetter: string,
  candidateName: string,
  jobTitle: string,
  company: string
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 25;
  const contentWidth = pageWidth - margin * 2;
  let y = 30;

  // Date
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  const today = new Date().toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });
  doc.text(today, margin, y);
  y += 15;

  // Subject line
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(`Re: ${jobTitle} at ${company}`, margin, y);
  y += 10;

  // Body
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);

  const paragraphs = coverLetter.split('\n\n');
  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) continue;

    const lines = doc.splitTextToSize(trimmed, contentWidth);
    for (const line of lines) {
      if (y > 270) {
        doc.addPage();
        y = 25;
      }
      doc.text(line, margin, y);
      y += 5;
    }
    y += 5; // Paragraph spacing
  }

  // Signature
  y += 10;
  if (y > 260) { doc.addPage(); y = 25; }
  doc.text('Sincerely,', margin, y);
  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.text(candidateName, margin, y);

  return doc.output('blob');
}
