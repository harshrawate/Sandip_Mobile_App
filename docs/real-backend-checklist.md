# Real backend checklist

Run once after setting `EXPO_PUBLIC_API_URL` (see README) and restarting with `npx expo start -c`. Do the steps in order. Stop and note anything that fails.

Before you start: the Demo chip is gone, and you have a real admin login and a real employee login.

## 1. Connection and public screens
- [ ] Home loads shop name, offers and products (no error, no Demo chip).
- [ ] Shop list shows products. Scroll to the bottom: more load (paging). The footer count is right. This proves the backend exposes `X-Total-Count` through CORS. If the count looks wrong or paging stops early, add `X-Total-Count` to the backend's exposed headers.
- [ ] Search, category and filter work and the count updates.
- [ ] Product page shows photos and details.
- [ ] About and Contact show the real shop profile (phone, address, owner).
- [ ] Switch off mobile data/Wi-Fi, open a list: an error with a **Retry** button shows. Turn network back on, tap Retry: the list loads.

## 2. Booking
- [ ] On a product, tap Book shop visit, enter name and phone, submit. Success message shows.
- [ ] The booking appears in the admin Bookings list.

## 3. Login and session
- [ ] Staff login with the admin account works. Wrong password shows an error.
- [ ] Close and reopen the app: still logged in (session restored).
- [ ] Stay logged in for more than 30 minutes (token lifetime), then open a list: it loads without asking to log in again (token refresh).
- [ ] Logout returns to the public app. Back button does not return into the admin area.

## 4. Roles
- [ ] Log in as an employee: no Employees, no Shop profile, no invoice Cancel.
- [ ] Log in as admin: all of the above are available.
- [ ] Deactivate a test employee as admin: that employee can no longer log in.

## 5. Products and offers
- [ ] Create a product with a photo (pick from gallery and take with camera). It shows in Shop and on its page.
- [ ] Edit it (price, name). Hide it: it disappears from the public Shop.
- [ ] Create an offer with an image, check it on Home, then delete it.

## 6. Customers, dues, stock
- [ ] Add a customer. Record a payment. Paying more than the dues records only the dues amount and shows "Dues cleared".
- [ ] Add a stock-in entry and check the stock report.

## 7. Invoices
- [ ] Create an invoice (customer, items, discount, part payment). Totals match the website.
- [ ] Open it and share/download the PDF on a phone. It opens in a PDF viewer.
- [ ] As admin, cancel a test invoice. Status and customer dues update.
- [ ] Dashboard figures change after the above.

## 8. Employees and shop profile (admin)
- [ ] Add an employee, edit, reset password, deactivate.
- [ ] Edit shop profile text and owner photo. Check About and Contact.

## Known differences: demo (mock) vs real backend

Things found while building. Check each against the real server.

- No admin get-by-id endpoint: edit forms find the record by paging through the list, so opening an item deep in a long list makes extra requests.
- Overpaying dues: the real backend answers 422; the app prevents it by limiting the amount to the dues. Confirm no unexpected 422 shows.
- Duplicate customer phones: the backend has no unique phone, so there is no "phone already used" message.
- Photo URLs: owner and product photos come back as backend paths. Confirm they display (full URL vs relative path) and that uploads via multipart work.
- PDF: the app downloads the invoice PDF and shares it with `expo-sharing`. This is untested on a physical device. On web it opens in a new tab and Safari may block the popup.
- Cancelled invoice detail still says dues were added and shows a balance due. Wording only.
- Resetting your own password signs the admin out with no notice. Employee list also offers Deactivate/Reset on your own row.
- Dashboard and list totals use backend field names. If a figure is blank, compare field names with the backend.
- Failed token refresh: any 4xx other than 408/429 ends the session; network errors keep it. Check behaviour when the server is briefly down.
- No product specs editor and no custom GST rate (the website has both).

## Build/release items still open
- App icon has transparent corners (fix before any iOS release).
- `ios.supportsTablet` is set but iOS is not used yet.
- `eas.json` has no `appVersionSource`; EAS may print a warning.
- `npm audit` reports moderate issues in transitive dependencies.
- Release signing and Play Store listing are not done.
