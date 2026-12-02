import { Router } from 'express';

const router = Router();

function renderLegalPage({ title, updatedDate, sections }) {
  const sectionHtml = sections
    .map(
      (sec) => `
      <section class="card">
        <h2>${sec.heading}</h2>
        ${sec.paragraphs.map((p) => `<p>${p}</p>`).join('')}
      </section>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — KTC Farm</title>
  <style>
    :root { color-scheme: light; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #FAFBF8;
      color: #111827;
      line-height: 1.6;
    }
    header {
      background: #1B5E20;
      color: #FFFFFF;
      padding: 28px 20px;
    }
    .wrap {
      max-width: 780px;
      margin: 0 auto;
    }
    header small {
      display: block;
      font-size: 12px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      opacity: 0.85;
      margin-bottom: 6px;
    }
    header h1 {
      margin: 0 0 4px;
      font-size: 26px;
    }
    header p {
      margin: 0;
      font-size: 13px;
      opacity: 0.9;
    }
    main {
      padding: 24px 20px 48px;
    }
    .card {
      background: #FFFFFF;
      border: 1px solid #E4E9E2;
      border-radius: 14px;
      padding: 18px 20px;
      margin-bottom: 14px;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 16px;
      color: #1B5E20;
    }
    p {
      margin: 0 0 10px;
      font-size: 14px;
      color: #374151;
    }
    p:last-child { margin-bottom: 0; }
    footer {
      font-size: 12px;
      color: #6B7280;
      margin-top: 20px;
      text-align: center;
    }
  </style>
</head>
<body>
  <header>
    <div class="wrap">
      <small>KTC Farm • Mandi Exchange</small>
      <h1>${title}</h1>
      <p>Last Updated: ${updatedDate}</p>
    </div>
  </header>
  <main class="wrap">
    ${sectionHtml}
    <footer>KTC Agricultural Marketplace &amp; Procurement Platform • Support: 1800-233-1947</footer>
  </main>
</body>
</html>`;
}

router.get('/privacy-policy', (_req, res) => {
  res
    .status(200)
    .type('html')
    .send(
      renderLegalPage({
        title: 'Privacy Policy',
        updatedDate: 'December 2, 2026',
        sections: [
          {
            heading: '1. Information We Collect',
            paragraphs: [
              'KTC Farm collects account identifiers (name, phone number, email address), business details (GSTIN, firm name), delivery or farm addresses, and farmer KYC/payout details (masked Aadhaar verification records, IFSC/bank account or UPI details) strictly required to operate agricultural procurement and wholesale trade.',
              'Location permissions are used only when you request nearby KTC hubs or pin a delivery/farm address on the map. Selected harvest or review photos are uploaded via the system Android Photo Picker without accessing unrelated media libraries.',
            ],
          },
          {
            heading: '2. How Your Data Is Used & Protected',
            paragraphs: [
              'All network traffic uses HTTPS encryption in transit. Authentication tokens are stored securely on-device.',
              'We never sell personal data to third parties. Hub operators and logistics partners receive only the information necessary to process weighbridge GRNs, payouts, and order deliveries.',
            ],
          },
          {
            heading: '3. Data Retention & Contact',
            paragraphs: [
              'You can request account deactivation directly in-app or review our Account Deletion policy at /legal/account-deletion. Statutory trade, invoice, GRN, and payout records are retained securely as required by tax and agricultural mandi compliance regulations.',
            ],
          },
        ],
      })
    );
});

router.get('/terms', (_req, res) => {
  res
    .status(200)
    .type('html')
    .send(
      renderLegalPage({
        title: 'Terms of Service & Mandi Rules',
        updatedDate: 'December 2, 2026',
        sections: [
          {
            heading: '1. Platform Scope',
            paragraphs: [
              'KTC Farm connects verified farmers, FPOs, KTC Mandi Hubs, and wholesale/retail buyers for direct agricultural procurement and trade under transparent daily rate benchmarks.',
            ],
          },
          {
            heading: '2. Grading, Weighment & Settlement',
            paragraphs: [
              'Perishable lots carry standard natural moisture tolerance during transit. Final farmer settlement is calculated strictly from verified electronic weighbridge net weight and approved grade on the Digital GRN.',
              'Buyer orders and weighbridge disputes must be reported within 24 hours of dispatch or gate clearance.',
            ],
          },
          {
            heading: '3. Acceptable Conduct & Reviews',
            paragraphs: [
              'Users must provide accurate identity, produce, and payment details. Abusive, spam, or misleading product reviews may be reported in-app and hidden by KTC moderation.',
            ],
          },
        ],
      })
    );
});

router.get('/account-deletion', (_req, res) => {
  res
    .status(200)
    .type('html')
    .send(
      renderLegalPage({
        title: 'Account Deactivation & Data Retention',
        updatedDate: 'December 2, 2026',
        sections: [
          {
            heading: '1. How to Deactivate Your Account In-App',
            paragraphs: [
              'Buyer Mode: Open Settings or Edit Profile -> tap "Delete Account", review the data retention summary, and confirm deactivation.',
              'Farmer Mode: Open Farmer Profile -> tap "Delete Account", review the data retention summary, and confirm deactivation.',
            ],
          },
          {
            heading: '2. Blocking Conditions Before Deactivation',
            paragraphs: [
              'To protect active deliveries and pending farmer settlements, accounts with in-transit orders, open supply tokens, or unsettled GRNs/payouts cannot be deactivated until those active obligations finish or settle.',
            ],
          },
          {
            heading: '3. What Happens After Confirmation',
            paragraphs: [
              'Your account is immediately deactivated and logged out across all devices, active access/refresh sessions are revoked, and your active phone/email identifiers are released.',
              'Transaction, order, GRN, payout, and compliance records—together with a secure archived backup of your account record—are retained safely in protected storage strictly per statutory, tax, and audit requirements.',
            ],
          },
        ],
      })
    );
});

export const legalRouter = router;
