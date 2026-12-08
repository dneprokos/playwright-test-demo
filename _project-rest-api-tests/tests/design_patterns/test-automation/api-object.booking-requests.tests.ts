/**
 * Design pattern demo: API Object (Test Automation; Page Object idea applied to HTTP, ≈ Fowler Gateway).
 * Copy of `tests/rest-api-example.tests.ts` (the original stays in place).
 *
 * BookingsApiRequests hides URLs, verbs and status checks; the `restApiRequests` facade hands it out.
 * No URL or status code appears in the test.
 * API Object: `services-rest-api/requests/bookings-requests.ts`.
 *
 * Difference from the original: the public booking data changes all the time, so this copy checks
 * the booking's shape instead of the old "Jim Brown" values (see docs/design-patterns.md, item 12).
 */
import { expect } from '@playwright/test';
import test from '@rest-tests/playwright-fixture-extention';
import { BookingModel } from '@root/services-rest-api/models/booking-model/booking-model';

test.describe.parallel('[API Object] Booking requests', () => {
    test('Get booking by id - Should return a booking', async ({ request, restApiRequests }) => {
        //Arrange
        const bookings = restApiRequests.bookingRequests(request);
        const allBookings = await bookings.getBookingIds();
        const lastBookingId = allBookings[allBookings.length - 1].bookingid;

        //Act
        const booking: BookingModel = await bookings.getBookingById(lastBookingId);

        //Assert
        expect(booking).toMatchObject({
            firstname: expect.any(String),
            lastname: expect.any(String),
            totalprice: expect.any(Number),
            depositpaid: expect.any(Boolean),
            bookingdates: { checkin: expect.any(String), checkout: expect.any(String) },
        });
    });
});
