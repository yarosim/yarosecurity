# Yaro Security Website

Welcome to the repository for the Yaro Security website, a leading provider of cybersecurity solutions and government contracting services. This project hosts the static HTML website showcasing our services, mission, and contact information.

## Overview

The Yaro Security website is built with HTML and CSS, designed to provide an informative and user-friendly experience for visitors seeking information about our cybersecurity services and government solutions. The site includes multiple pages, such as Home, Services, About, and Contact, each designed to offer detailed insights into what Yaro Security can provide.

## Features

- **Responsive Design:** Ensures that our website looks great on both desktop and mobile devices.
- **Contact Form:** Integrated with `mailto` for direct communication via email.
- **Informative Sections:** Detailed descriptions of services, company mission, and team expertise.

## Getting Started

To get a local copy up and running follow these simple steps.

### Prerequisites

This project requires no special packages, just a modern web browser to open HTML files.

### Installation

1. Clone the repository:
   ```sh
   git clone https://github.com/your-username/your-username.github.io.git
   ```

## TraderFlo

TraderFlo lives in `tradebpt/` and is published at <https://yarosim.github.io/yarosecurity/tradebpt/>. It is a paper-trading desk and a set of calculators from Yaro Security. It does not send live orders.

### Checkout URLs

Stripe Payment Links are in `tradebpt/config.js`:

- `PRO_CHECKOUT_URL` — Pro, $19/month
- `ELITE_CHECKOUT_URL` — Elite, $49/month

Point the Payment Links at:

- `https://yarosim.github.io/yarosecurity/tradebpt/?plan=pro`
- `https://yarosim.github.io/yarosecurity/tradebpt/?plan=elite`

An empty string makes the button say "Coming soon" and open a contact email.

### Soft gate

Plan checks run in the browser only. `?plan=pro` and `?plan=elite` store the tier in `localStorage` and show a welcome message. `?plan=free` clears it. This is a soft gate so a static site can demonstrate tiers. It is not access control. Real entitlement checks would need a backend that verifies the Stripe subscription.

Journal CSV export is available on the free tier. Pro adds one paper bot, alerts, and the SMA backtest. Elite adds two more bot configs and the other backtest rules.

Charts on the desk use TradingView Lightweight Charts 4.2.0 (Apache-2.0, see `tradebpt/vendor/lightweight-charts.LICENSE.txt`). The desk font is JetBrains Mono (SIL Open Font License, see `tradebpt/fonts/OFL.txt`).
