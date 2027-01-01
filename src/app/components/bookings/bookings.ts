import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../services/data.service';
import { AuthService } from '../../services/auth.service';
import { Booking } from '../../models/booking.model';
import { daysBetweenDateInputs, isValidDateInput, localDateInputValue } from '../../utils/rental-rules';

@Component({
  selector: 'app-bookings',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
  templateUrl: './bookings.html',
  styleUrl: './bookings.css'
})
export class BookingsComponent {
  bookings: Booking[] = [];
  searchText = '';
  message = '';
  error = '';

  constructor(private data: DataService, private auth: AuthService) {
    this.loadBookings();
  }

  loadBookings(): void {
    const user = this.auth.getUser();
    this.bookings = user ? this.data.getBookingsOfUser(user.id) : [];
  }

  filteredBookings(): Booking[] {
    const text = this.searchText.trim().toLowerCase();
    return this.bookings.filter(booking =>
      !text || `${booking.carName} ${booking.status} ${booking.pickupLocation}`.toLowerCase().includes(text)
    );
  }

  carImage(booking: Booking): string {
    return this.data.getCarById(booking.carId)?.imageUrl || '/assets/car-placeholder.svg';
  }

  onImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    image.onerror = null;
    image.src = '/assets/car-placeholder.svg';
  }

  formatDate(value: string): string {
    if (!isValidDateInput(value)) return value;
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric'
    });
  }

  displayStatus(status: Booking['status']): string {
    return status === 'Booked' ? 'Confirmed' : status;
  }

  canCancel(booking: Booking): boolean {
    return booking.status === 'Booked' && isValidDateInput(booking.startDate) && booking.startDate > localDateInputValue();
  }

  cancelBooking(booking: Booking): void {
    if (!this.canCancel(booking)) {
      this.error = 'Only bookings scheduled for a future date can be cancelled.';
      this.message = '';
      return;
    }
    const today = localDateInputValue();
    const daysLeft = daysBetweenDateInputs(today, booking.startDate);
    const refundPercent = daysLeft > 3 ? 100 : 50;
    const refundAmount = Math.round(booking.totalAmount * refundPercent / 100);
    const sure = confirm(
      `Cancel booking #${booking.id} for ${booking.carName}?\n\n` +
      `Estimated demo refund: ₹${refundAmount} (${refundPercent}%).\n` +
      'This is a local demo only. No payment has been collected and no real refund is processed.'
    );
    if (!sure) return;

    const user = this.auth.getUser();
    if (!user) return;
    const result = this.data.cancelBooking(user.id, booking.id);
    if (result.success) {
      this.message = result.message;
      this.error = '';
      this.loadBookings();
    } else {
      this.error = result.message;
      this.message = '';
    }
  }
}
