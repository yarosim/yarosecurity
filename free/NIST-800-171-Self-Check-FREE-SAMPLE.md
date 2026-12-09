# CMMC / NIST SP 800-171 Rev 2 Self-Check: Free Sample

All 110 security requirements, 14 families. For each: plain-English requirement, small-supplier implementation, evidence, common gaps. Mark status in `gap-tracker.csv`. A control only counts MET if you can show an assessor the evidence.

---

## 3.1 Access Control (22 controls)

**3.1.1 Limit system access to authorized users, processes, devices.** Every account individually assigned; no shared logins. *Evidence:* account inventory, offboarding records. *Common gap:* shared shop-floor logins; ex-employee accounts never disabled.

**3.1.2 Limit access to authorized transactions/functions.** Role-based permissions. *Evidence:* role matrix, group memberships. *Common gap:* everyone is ERP/Domain admin.

**3.1.3 Control the flow of CUI per approved authorizations.** Restrict CUI flow (firewall rules, DLP). *Evidence:* data-flow diagram, firewall exports. *Common gap:* no flow diagram; CUI scattered.

**3.1.4 Separate duties of individuals.** No one both performs and approves security actions. *Evidence:* duty-separation doc, review records. *Common gap:* single IT person no independent review — document owner oversight.

**3.1.5 Employ least privilege.** Minimum necessary access. *Evidence:* privileged account list. *Common gap:* users run as local admin.

**3.1.6 Use non-privileged accounts for non-security functions.** Two-account model. *Evidence:* paired account inventory. *Common gap:* admins read email from admin account.

**3.1.7 Prevent non-privileged execution of privileged functions; audit them.** *Evidence:* GPO exports, elevation logs. *Common gap:* users install anything.

**3.1.8 Limit unsuccessful logon attempts.** Lockout 3–5 failures everywhere CUI touches. *Evidence:* policy exports. *Common gap:* lockout on laptops not ERP/devices.

**3.1.9 Privacy/security notices (monitoring consent).** Login banner. *Evidence:* GPO legal notice. *Common gap:* only on workstations.

**3.1.10 Session lock with pattern-hiding.** 15-min screen lock. *Evidence:* GPO settings. *Common gap:* users disable it.

**3.1.11 Terminate sessions after defined conditions.** Enforced timeouts. *Evidence:* timeout configs. *Common gap:* documented not enforced.

**3.1.12 Monitor and control remote-access sessions.** Managed logged gateway. *Evidence:* remote-access policy, VPN logs. *Common gap:* exposed RDP.

**3.1.13 Cryptographic protection of CUI in transit.** TLS/VPN. *Evidence:* TLS config. *Common gap:* CUI emailed clear.

**3.1.14 Route remote access through managed control points.** Single entry. *Evidence:* network diagram, firewall rules. *Common gap:* ad-hoc remote paths.

**3.1.15 Encrypt CUI on remote-access devices.** Full-disk encryption. *Evidence:* BitLocker status. *Common gap:* unencrypted personal laptops.

**3.1.16 Implement session lock/termination controls (prove it fires).** *Evidence:* tested example. *Common gap:* GPO not applied everywhere.

**3.1.17 Refuse network requests by origin (allowlists).** *Evidence:* GPO/firewall allowlists. *Common gap:* compensate via gateway.

**3.1.18 Control WLANs for CUI.** WPA2/3-Enterprise, isolated guest. *Evidence:* wireless config. *Common gap:* shared PSK.

**3.1.19 Encrypt CUI on mobile devices.** *Evidence:* MDM/encryption report. *Common gap:* unmanaged phones.

**3.1.20 Verify/control connections to external systems.** *Evidence:* interconnection list. *Common gap:* shadow vendor connections.

**3.1.21 Limit external connections to systems storing CUI.** *Evidence:* firewall policy. *Common gap:* uncontrolled FTP.

**3.1.22 FCI/CUI disclosure controls.** *Evidence:* marking policy. *Common gap:* unmarked downloads.

## 3.2 Awareness & Training (3 controls)

**3.2.1 Ensure MGMT/admins/security trained.** *Evidence:* training certs. *Common gap:* nobody tracks it.

**3.2.2 Ensure personnel trained for security duties.** Annual awareness training. *Evidence:* training records. *Common gap:* "training" = an email.

**3.2.3 Training on recognizing/reporting threats.** *Evidence:* training, phishing test. *Common gap:* no simulation.


---
Free sample: the first section (Access Control) of the NIST SP 800-171 Rev 2 self-assessment checklist.

Want a scored report with a 30-day plan? The Security Self-Assessment Report ($149) turns your questionnaire answers into a weighted score and prioritized fixes: https://buy.stripe.com/9B6fZh5E8cxu87E6fi2Jk0O
