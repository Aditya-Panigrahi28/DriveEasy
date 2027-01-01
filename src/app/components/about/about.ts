import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-about',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink],
  templateUrl: './about.html',
  styleUrl: './about.css'
})
export class AboutComponent {
  services = [
    { title: 'Vehicle discovery', text: 'Browse sample cars with matching make-and-model photographs, specifications and daily rates.' },
    { title: 'Rental estimate', text: 'Choose a vehicle and date range to preview the rental cost before saving a booking.' },
    { title: 'Driver option', text: 'Compare self-drive with an optional sample driver selection and daily charge.' },
    { title: 'Pickup preference', text: 'Choose a sample branch pickup or add a delivery address for the demo calculation.' },
    { title: 'Customer account', text: 'Create a local customer account and sign in to access your own booking history.' },
    { title: 'Booking management', text: 'Review your saved bookings and apply the sample cancellation rules to future bookings.' }
  ];

  faqs = [
    { question: 'Is this a real car rental service?', answer: 'No. DriveEasy is a frontend portfolio demonstration with sample fleet, rates and availability data.' },
    { question: 'Are the photos of the listed cars?', answer: 'The vehicle photographs are linked to Wikimedia Commons files identified as the listed make and model. Credits and licence information are provided in IMAGE-CREDITS.md.' },
    { question: 'Does the application take payment?', answer: 'No. The payment preference is labelled as a demo only. No card, UPI or cash transaction is processed.' },
    { question: 'Where are accounts and bookings saved?', answer: 'They are stored in local storage in the current browser profile. They are not synced to a server or another device.' },
    { question: 'Can I cancel a booking?', answer: 'A future booking can be cancelled using the sample policy shown on the bookings page. The displayed refund is an estimate only; no real refund is processed.' },
    { question: 'Can I use real customer information?', answer: 'No. This browser-only demo does not provide production-grade authentication, privacy controls or server-side protection. Use fictional test data only.' }
  ];
}
