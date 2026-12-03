const PDFDocument = require('pdfkit');

const formatDate = (dateVal) => {
  if (!dateVal) return '';
  return new Date(dateVal).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
};

const toSafeSlug = (title) => {
  const cleaned = String(title || 'trip')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'trip';
};

/**
 * Streams a formatted trip itinerary PDF (trip details, activities by day, and budget summary)
 * directly to the Express HTTP response.
 */
const streamItineraryPdf = (res, { trip, activities, budgetSummary }) => {
  const filename = `itinerary-${toSafeSlug(trip.title)}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  doc.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'Failed to generate PDF' });
    } else {
      res.destroy(err);
    }
  });
  doc.pipe(res);

  const currency = budgetSummary.currency || trip.currency || 'USD';
  const totalDays = trip.totalDays || 1;

  // Title & Trip Details
  doc
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor('#1e293b')
    .text(trip.title || 'Trip Itinerary');

  doc.moveDown(0.35);
  doc
    .font('Helvetica')
    .fontSize(11)
    .fillColor('#475569')
    .text(`Destination: ${trip.destination || 'N/A'}`)
    .text(`Dates: ${formatDate(trip.startDate)} - ${formatDate(trip.endDate)} (${totalDays} Days)`)
    .text(`Target Budget: ${currency} ${Number(budgetSummary.budget || 0).toLocaleString()}`);

  doc.moveDown(0.75);
  doc
    .moveTo(doc.page.margins.left, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .strokeColor('#cbd5e1')
    .lineWidth(1)
    .stroke();
  doc.moveDown(0.75);

  // Activities Grouped by Day
  doc
    .font('Helvetica-Bold')
    .fontSize(14)
    .fillColor('#0f172a')
    .text('Day-by-Day Itinerary');
  doc.moveDown(0.4);

  for (let day = 1; day <= totalDays; day += 1) {
    const dayActivities = activities
      .filter((a) => a.dayNumber === day)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#4f46e5')
      .text(`Day ${day}`);
    doc.moveDown(0.2);

    if (dayActivities.length === 0) {
      doc
        .font('Helvetica-Oblique')
        .fontSize(10)
        .fillColor('#64748b')
        .text('No activities scheduled.');
      doc.moveDown(0.5);
      continue;
    }

    for (const act of dayActivities) {
      const timeLabel = act.time || '10:00';
      const costVal = Number(act.cost) || 0;
      const categoryLabel = act.category ? ` [${act.category}]` : '';

      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor('#1e293b')
        .text(`${timeLabel}  -  ${act.title}${categoryLabel}`);

      const details = [];
      if (act.location?.name) details.push(`Location: ${act.location.name}`);
      details.push(`Cost: ${currency} ${costVal.toLocaleString()}`);

      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#475569')
        .text(`    ${details.join('  |  ')}`);

      if (act.notes) {
        doc
          .font('Helvetica-Oblique')
          .fontSize(9)
          .fillColor('#64748b')
          .text(`    Notes: ${act.notes}`);
      }

      doc.moveDown(0.35);
    }

    doc.moveDown(0.3);
  }

  // Budget Summary Section
  doc.moveDown(0.5);
  doc
    .moveTo(doc.page.margins.left, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .strokeColor('#cbd5e1')
    .lineWidth(1)
    .stroke();
  doc.moveDown(0.75);

  doc
    .font('Helvetica-Bold')
    .fontSize(14)
    .fillColor('#0f172a')
    .text('Budget Summary');
  doc.moveDown(0.35);

  doc
    .font('Helvetica')
    .fontSize(10.5)
    .fillColor('#1e293b')
    .text(`Target Budget: ${currency} ${Number(budgetSummary.budget || 0).toLocaleString()}`)
    .text(`Total Planned: ${currency} ${Number(budgetSummary.total || 0).toLocaleString()} (${budgetSummary.percentUsed || 0}%)`);

  if (budgetSummary.overBudget > 0) {
    doc
      .fillColor('#be123c')
      .text(`Over Budget By: ${currency} ${Number(budgetSummary.overBudget).toLocaleString()}`);
  } else {
    doc
      .fillColor('#047857')
      .text(`Remaining Budget: ${currency} ${Number(budgetSummary.remaining || 0).toLocaleString()}`);
  }

  if (Array.isArray(budgetSummary.byCategory) && budgetSummary.byCategory.length > 0) {
    doc.moveDown(0.4);
    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .fillColor('#334155')
      .text('Breakdown by Category:');
    doc.moveDown(0.2);

    for (const row of budgetSummary.byCategory) {
      const catName = row.category.charAt(0).toUpperCase() + row.category.slice(1);
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#475569')
        .text(
          `  - ${catName}: ${currency} ${Number(row.total || 0).toLocaleString()} (${row.percentage}% | ${row.count} ${row.count === 1 ? 'item' : 'items'})`
        );
    }
  }

  doc.end();
};

module.exports = { streamItineraryPdf };
