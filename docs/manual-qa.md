# Manual QA (real Android phone)

Run on a real phone. Test at least a small phone (about 360 x 640 dp) and a large one (about 412 x 915 dp, or a tablet/emulator). Use demo mode or the real backend. Tick each box.

## Every screen
- [ ] Android back button goes to the previous screen (never exits unexpectedly, never loops).
- [ ] Back on a form with a keyboard open closes the keyboard first or leaves cleanly.
- [ ] Content is not hidden under the status bar, notch or bottom gesture bar (safe area).
- [ ] Keyboard does not cover the field you are typing in; you can scroll to the Save button.
- [ ] Rotate to landscape and back: no crash, no lost screen, usable (the app is portrait-locked, so staying portrait is also fine).
- [ ] Text is readable at large system font size. Buttons are easy to tap.
- [ ] Slow or no network: error with Retry, no blank screen.

## Public app
- [ ] Shop: offers carousel swipes and auto-moves; tapping an offer opens its link (the demo offers open the Mobiles and Accessories category pages, not "Unmatched Route"); product sections load.
- [ ] Shop: product grid, search, filter sheet (opens, closes with back), sort, Load more.
- [ ] Category page opens from Home/Shop and back works.
- [ ] Product: photo gallery swipes, details, price. Book shop visit sheet: validation for name and phone, success message.
- [ ] Call and WhatsApp buttons open the dialer / WhatsApp (hidden while phone is the placeholder).
- [ ] About: shop and owner details, owner photo.
- [ ] Contact: address, map link, phone, hours.
- [ ] Staff login link reaches the login screen.

## Staff login
- [ ] Wrong password shows an error. Correct login opens the Dashboard.
- [ ] Show/hide password works, keyboard Next/Done moves sensibly.

## Admin screens
Bottom tabs: Dashboard, Bookings, Customers, Invoices, More.
- [ ] Dashboard: figures show; they update after creating an invoice or stock-in.
- [ ] Bookings: list, filter by status, change status, pull to refresh.
- [ ] Customers: list, search, add, open one, edit, record payment (paying more than the dues records only the dues and shows "Dues cleared"), delete.
- [ ] Invoices: list, create (pick customer, add items with the product picker, discount, payment), open detail, cancel (admin only).
- [ ] Invoice PDF: tap share/download. Share sheet opens and the PDF opens in a viewer (cannot be tested in a browser).
- [ ] More: links to Products, Offers, Stock, Employees (admin only), Shop profile (admin only), Logout.
- [ ] Products: list, search, create, edit, hide/show, delete.
- [ ] Product photo: pick from gallery; take with camera (permission prompt appears, deny once and check the message, then allow). Photo shows after save.
- [ ] Offers: list, create with image, edit, delete. Camera and gallery as above.
- [ ] Stock: add stock-in entry, entry list, report by date.
- [ ] Employees (admin): add, edit, reset password, deactivate/reactivate.
- [ ] Shop profile (admin): edit text fields and save; change owner photo from gallery/camera.
- [ ] Logout: returns to the public app; Back does not return to admin; logging in again works.
- [ ] Log in as employee: admin-only items are missing.

## After the test
Note the phone model, Android version, screen size and anything that failed, with the screen name.
