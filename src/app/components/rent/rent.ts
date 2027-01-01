import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../services/data.service';
import { AuthService } from '../../services/auth.service';
import { Car } from '../../models/car.model';
import { Driver } from '../../models/driver.model';
import { Booking } from '../../models/booking.model';
import { isValidDateInput, localDateInputValue, rentalDays } from '../../utils/rental-rules';

@Component({
  selector: 'app-rent',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
  templateUrl: './rent.html',
  styleUrl: './rent.css'
})
export class RentComponent {
  cars: Car[] = [];
  drivers: Driver[] = [];
  customerName = '';
  customerPhone = '';
  selectedCar: Car | null = null;
  selectedDriver: Driver | null = null;
  startDate = '';
  endDate = '';
  minDate = localDateInputValue();
  branches: string[] = [];
  pickupType: 'Self Pickup' | 'Home Delivery' = 'Self Pickup';
  selectedBranch = this.branches[0];
  deliveryAddress = '';
  deliveryCharge = 0;
  numberOfDays = 0;
  totalAmount = 0;
  driverChargePerDay = 0;
  error = '';

  constructor(
    private data: DataService,
    private auth: AuthService,
    private route: ActivatedRoute,
    private router: Router
  ) {
    this.cars = this.data.getAvailableCars();
    this.drivers = this.data.getAvailableDrivers();
    this.branches = ['Mumbai', 'Thane', 'Navi Mumbai', 'Pune'];
    this.selectedBranch = this.branches[0];
    this.deliveryCharge = 300;
    this.driverChargePerDay = this.data.driverChargePerDay;
    const user = this.auth.getUser();
    if (user) {
      this.customerName = user.name;
      this.customerPhone = user.phone;
    }
    this.selectedCar = this.cars[0] ?? null;
    const carIdParam = this.route.snapshot.queryParamMap.get('carId');
    const carId = carIdParam ? Number(carIdParam) : NaN;
    if (Number.isSafeInteger(carId)) this.selectedCar = this.cars.find(car => car.id === carId) ?? this.selectedCar;
    this.calculateTotal();
  }


  setDriverOption(withDriver: boolean): void {
    this.selectedDriver = withDriver ? (this.drivers[0] ?? null) : null;
    this.calculateTotal();
  }

  onImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    image.onerror = null;
    image.src = '/assets/car-placeholder.svg';
  }

  calculateTotal(): void {
    this.error = '';
    this.numberOfDays = 0;
    this.totalAmount = 0;
    if (!this.startDate || !this.endDate) return;
    if (!isValidDateInput(this.startDate) || !isValidDateInput(this.endDate)) {
      this.error = 'Choose valid calendar dates.';
      return;
    }
    if (this.startDate < this.minDate) {
      this.error = 'The start date cannot be before today.';
      return;
    }
    const days = rentalDays(this.startDate, this.endDate);
    if (days <= 0) {
      this.error = 'The end date must be after the start date.';
      return;
    }
    this.numberOfDays = days;
    const carCost = this.selectedCar ? this.selectedCar.pricePerDay * days : 0;
    const driverCost = this.selectedDriver ? this.driverChargePerDay * days : 0;
    const deliveryCost = this.pickupType === 'Home Delivery' ? this.deliveryCharge : 0;
    const amount = carCost + driverCost + deliveryCost;
    if (!Number.isSafeInteger(amount) || amount < 0) {
      this.numberOfDays = 0;
      this.error = 'The total could not be calculated. Check your selected options.';
      return;
    }
    this.totalAmount = amount;
  }

  createBooking(): void {
    const user = this.auth.getUser();
    if (!user) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: '/rent' } });
      return;
    }
    this.calculateTotal();
    const cleanName = this.customerName.trim().replace(/\s+/g, ' ');
    const cleanPhone = this.customerPhone.replace(/\D/g, '');
    if (cleanName.length < 2 || cleanName.length > 80) {
      this.error = 'Enter a valid full name (2–80 characters).';
      return;
    }
    if (!/^[\p{L}\p{M} .'-]+$/u.test(cleanName)) {
      this.error = 'The name contains unsupported characters.';
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      this.error = 'Enter a valid 10-digit Indian mobile number.';
      return;
    }
    if (!this.selectedCar) {
      this.error = 'Choose an available vehicle.';
      return;
    }
    if (this.error || this.numberOfDays <= 0 || this.totalAmount <= 0) {
      this.error = this.error || 'Choose a valid rental date range.';
      return;
    }
    if (!this.data.isCarAvailableForRange(this.selectedCar.id, this.startDate, this.endDate)) {
      this.error = 'This vehicle is not available for the selected dates. Choose another vehicle or date range.';
      return;
    }
    if (this.selectedDriver && !this.data.isDriverAvailableForRange(this.selectedDriver.id, this.startDate, this.endDate)) {
      this.error = 'This driver is not available for the selected dates. Choose another driver or date range.';
      return;
    }
    if (this.pickupType === 'Home Delivery' && (this.deliveryAddress.trim().length < 8 || this.deliveryAddress.trim().length > 240)) {
      this.error = 'Enter a delivery address between 8 and 240 characters.';
      return;
    }
    if (this.pickupType === 'Self Pickup' && !this.branches.includes(this.selectedBranch)) {
      this.error = 'Choose a valid pickup location.';
      return;
    }

    const pickupLocation = this.pickupType === 'Self Pickup' ? this.selectedBranch : this.deliveryAddress.trim();
    const newBooking: Booking = {
      id: 0,
      userId: user.id,
      customerName: cleanName,
      customerPhone: cleanPhone,
      carId: this.selectedCar.id,
      carName: this.selectedCar.name,
      driverId: this.selectedDriver?.id ?? null,
      driverName: this.selectedDriver?.name ?? 'Self drive',
      startDate: this.startDate,
      endDate: this.endDate,
      numberOfDays: this.numberOfDays,
      pickupType: this.pickupType,
      pickupLocation,
      deliveryCharge: this.pickupType === 'Home Delivery' ? this.deliveryCharge : 0,
      paymentMethod: 'Not collected (demo only)',
      totalAmount: this.totalAmount,
      status: 'Booked',
      cancellationCharge: 0,
      refundAmount: 0
    };

    if (!this.data.addBooking(newBooking)) {
      this.error = 'The booking could not be saved. Availability may have changed; review your choices and try again.';
      return;
    }
    this.router.navigate(['/bookings']);
  }

  clearForm(): void {
    this.selectedCar = null;
    this.selectedDriver = null;
    this.startDate = '';
    this.endDate = '';
    this.numberOfDays = 0;
    this.totalAmount = 0;
    this.pickupType = 'Self Pickup';
    this.selectedBranch = this.branches[0];
    this.deliveryAddress = '';
    this.error = '';
  }
}
