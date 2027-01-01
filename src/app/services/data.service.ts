import { Injectable } from '@angular/core';
import { Car } from '../models/car.model';
import { Driver } from '../models/driver.model';
import { Booking } from '../models/booking.model';
import { dateRangesOverlap, daysBetweenDateInputs, isValidDateInput, localDateInputValue } from '../utils/rental-rules';

export interface CancellationResult {
  success: boolean;
  message: string;
  refundAmount: number;
  cancellationCharge: number;
  refundPercent: number;
}

@Injectable({ providedIn: 'root' })
export class DataService {
  private cars: Car[] = this.defaultCars();
  private drivers: Driver[] = this.defaultDrivers();
  private bookings: Booking[] = this.defaultBookings();
  readonly driverChargePerDay = 500;

  constructor() {
    this.loadFromStorage();
  }

  private defaultCars(): Car[] {
    return [
      { id: 1, name: 'Toyota Innova Crysta', model: '2022', type: 'MUV', pricePerDay: 2500, seats: 7, fuel: 'Diesel', transmission: 'Manual', available: true,
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Toyota_Innova_Crysta.jpg?width=1280' },
      { id: 2, name: 'Maruti Swift', model: '2021', type: 'Hatchback', pricePerDay: 1200, seats: 5, fuel: 'Petrol', transmission: 'Manual', available: true,
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Swift.jpg?width=1280' },
      { id: 3, name: 'Hyundai Creta', model: '2023', type: 'SUV', pricePerDay: 2200, seats: 5, fuel: 'Petrol', transmission: 'Automatic', available: true,
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Hyundai_Creta_1.5_Premium_%282023%29_%2853508414797%29.jpg?width=1280' },
      { id: 4, name: 'Honda City', model: '2020', type: 'Sedan', pricePerDay: 1800, seats: 5, fuel: 'Petrol', transmission: 'Automatic', available: true,
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Honda_City_2020.jpg?width=1280' },
      { id: 5, name: 'Tata Nexon', model: '2023', type: 'SUV', pricePerDay: 2000, seats: 5, fuel: 'Petrol', transmission: 'Automatic', available: true,
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/2023_Tata_Nexon_XZA%2B_front_view.jpg?width=1280' },
      { id: 6, name: 'Mahindra Thar', model: '2023', type: 'SUV', pricePerDay: 3000, seats: 4, fuel: 'Diesel', transmission: 'Manual', available: false,
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Mahindra_Thar_Photoshoot_at_Perupalem_Beach_%28West_Godavari_District%2C_AP%2C_India%29_Djdavid.jpg?width=1280' },
      { id: 7, name: 'Maruti Ertiga', model: '2021', type: 'MUV', pricePerDay: 1900, seats: 7, fuel: 'CNG', transmission: 'Manual', available: true,
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Suzuki_Ertiga_1.5_GLX_2021.jpg?width=1280' },
      { id: 8, name: 'Hyundai i20', model: '2022', type: 'Hatchback', pricePerDay: 1400, seats: 5, fuel: 'Petrol', transmission: 'Automatic', available: true,
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Hyundai_i20_%28BC3%29_IMG_5670.jpg?width=1280' }
    ];
  }

  private defaultDrivers(): Driver[] {
    return [
      { id: 1, name: 'Sample Driver 1', experience: 8, available: true },
      { id: 2, name: 'Sample Driver 2', experience: 5, available: true },
      { id: 3, name: 'Sample Driver 3', experience: 3, available: true },
      { id: 4, name: 'Sample Driver 4', experience: 11, available: false },
      { id: 5, name: 'Sample Driver 5', experience: 6, available: true }
    ];
  }

  private defaultBookings(): Booking[] {
    // Start with an empty history instead of showing outdated, fabricated trips.
    return [];
  }


  private legacyAdminUserIds(): Set<number> {
    const ids = new Set<number>();
    try {
      const raw = localStorage.getItem('de_users');
      if (!raw) return ids;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return ids;
      for (const value of parsed) {
        if (!value || typeof value !== 'object') continue;
        const record = value as { id?: unknown; role?: unknown };
        if (typeof record.role === 'string' && ['admin', 'administrator'].includes(record.role.trim().toLowerCase()) &&
            Number.isInteger(record.id) && Number(record.id) > 0) ids.add(Number(record.id));
      }
    } catch { /* AuthService handles malformed account storage separately. */ }
    return ids;
  }

  private readArray<T>(key: string, fallback: T[], isValid: (value: unknown) => value is T): T[] {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isValid) : fallback;
    } catch {
      try { localStorage.removeItem(key); } catch { /* Browser storage may be disabled. */ }
      return fallback;
    }
  }

  private isBooking(value: unknown): value is Booking {
    if (!value || typeof value !== 'object') return false;
    const booking = value as Partial<Booking>;
    const validDriver = booking.driverId === null || (Number.isInteger(booking.driverId) && Number(booking.driverId) > 0);
    const validStatus = ['Booked', 'Completed', 'Cancelled'].includes(String(booking.status));
    const validDates = typeof booking.startDate === 'string' && typeof booking.endDate === 'string' &&
      isValidDateInput(booking.startDate) && isValidDateInput(booking.endDate) &&
      booking.endDate > booking.startDate &&
      Number.isInteger(booking.numberOfDays) && booking.numberOfDays === daysBetweenDateInputs(booking.startDate, booking.endDate);
    const expectedDelivery = booking.pickupType === 'Home Delivery' ? 300 : 0;
    const validPickup = booking.pickupType === 'Home Delivery'
      ? typeof booking.pickupLocation === 'string' && booking.pickupLocation.trim().length >= 8 && booking.pickupLocation.trim().length <= 240
      : booking.pickupType === 'Self Pickup' && typeof booking.pickupLocation === 'string' &&
        ['Mumbai', 'Thane', 'Navi Mumbai', 'Pune'].includes(booking.pickupLocation);
    const car = this.cars.find(item => item.id === booking.carId);
    const driver = booking.driverId === null ? undefined : this.drivers.find(item => item.id === booking.driverId);
    const expectedTotal = car && validDates && typeof booking.numberOfDays === 'number'
      ? car.pricePerDay * booking.numberOfDays + (driver ? this.driverChargePerDay * booking.numberOfDays : 0) + expectedDelivery
      : Number.NaN;
    const totalAmount = booking.totalAmount;
    const refundAmount = booking.refundAmount;
    const cancellationCharge = booking.cancellationCharge;
    const validFinancials = typeof totalAmount === 'number' && Number.isFinite(totalAmount) && totalAmount > 0 &&
      typeof refundAmount === 'number' && Number.isFinite(refundAmount) && refundAmount >= 0 &&
      typeof cancellationCharge === 'number' && Number.isFinite(cancellationCharge) && cancellationCharge >= 0 &&
      (booking.status === 'Cancelled'
        ? refundAmount + cancellationCharge === totalAmount
        : refundAmount === 0 && cancellationCharge === 0);

    return Number.isInteger(booking.id) && Number(booking.id) > 0 &&
      Number.isInteger(booking.userId) && Number(booking.userId) > 0 &&
      typeof booking.customerName === 'string' && booking.customerName.trim().length >= 2 && booking.customerName.trim().length <= 80 &&
      typeof booking.customerPhone === 'string' && /^[6-9]\d{9}$/.test(booking.customerPhone) &&
      Number.isInteger(booking.carId) && Number(booking.carId) > 0 &&
      typeof booking.carName === 'string' && booking.carName.length > 0 && booking.carName.length <= 100 &&
      !!car && booking.carName === car.name && validDriver && (booking.driverId === null || !!driver) &&
      typeof booking.driverName === 'string' && validDates && validStatus && validPickup &&
      Number.isFinite(booking.deliveryCharge) && Number(booking.deliveryCharge) === expectedDelivery &&
      Number.isSafeInteger(expectedTotal) && totalAmount === expectedTotal &&
      typeof booking.paymentMethod === 'string' && validFinancials;
  }

  private saveToStorage(): boolean {
    try {
      localStorage.setItem('de_bookings', JSON.stringify(this.bookings));
      return true;
    } catch {
      console.warn('DriveEasy could not save changes to browser storage. Check browser storage settings and try again.');
      return false;
    }
  }

  private loadFromStorage(): void {
    // Keep the sample inventory immutable in this customer-only demo. This also
    // discards custom fleet edits left behind by older admin-enabled versions.
    this.cars = this.defaultCars();
    this.drivers = this.defaultDrivers();
    try {
      localStorage.removeItem('de_cars');
      localStorage.removeItem('de_drivers');
    } catch { /* Browser storage may be disabled. */ }
    const legacyAdminIds = this.legacyAdminUserIds();
    const storedBookings = this.readArray<Booking>('de_bookings', this.defaultBookings(), value => this.isBooking(value));
    const seenBookingIds = new Set<number>();
    this.bookings = storedBookings.filter(booking => {
      if (legacyAdminIds.has(booking.userId) || seenBookingIds.has(booking.id)) return false;
      seenBookingIds.add(booking.id);
      return true;
    });
    if (this.bookings.length !== storedBookings.length) this.saveToStorage();
    this.bookings = this.bookings.map(booking => ({
      ...booking,
      paymentMethod: 'Not collected (demo only)',
      driverName: booking.driverId === null ? 'Self drive' : `Sample Driver ${booking.driverId}`
    }));
    this.markExpiredBookingsCompleted();
  }

  private markExpiredBookingsCompleted(): void {
    const today = localDateInputValue();
    const changed: Booking[] = [];
    for (const booking of this.bookings) {
      if (booking.status === 'Booked' && isValidDateInput(booking.endDate) && booking.endDate <= today) {
        booking.status = 'Completed';
        changed.push(booking);
      }
    }
    if (changed.length > 0 && !this.saveToStorage()) {
      for (const booking of changed) booking.status = 'Booked';
    }
  }

  getCars(): Car[] {
    return this.cars.map(car => ({ ...car }));
  }

  getAvailableCars(): Car[] {
    return this.cars.filter(car => car.available).map(car => ({ ...car }));
  }

  getCarById(id: number): Car | undefined {
    const car = this.cars.find(item => item.id === id);
    return car ? { ...car } : undefined;
  }

  getAvailableDrivers(): Driver[] {
    return this.drivers.filter(driver => driver.available).map(driver => ({ ...driver }));
  }

  isCarAvailableForRange(carId: number, startDate: string, endDate: string): boolean {
    const car = this.cars.find(item => item.id === carId);
    if (!car || !car.available || !isValidDateInput(startDate) || !isValidDateInput(endDate) || endDate <= startDate) return false;
    return !this.bookings.some(booking => booking.carId === carId && booking.status === 'Booked' &&
      dateRangesOverlap(startDate, endDate, booking.startDate, booking.endDate));
  }

  isDriverAvailableForRange(driverId: number, startDate: string, endDate: string): boolean {
    const driver = this.drivers.find(item => item.id === driverId);
    if (!driver || !driver.available || !isValidDateInput(startDate) || !isValidDateInput(endDate) || endDate <= startDate) return false;
    return !this.bookings.some(booking => booking.driverId === driverId && booking.status === 'Booked' &&
      dateRangesOverlap(startDate, endDate, booking.startDate, booking.endDate));
  }

  getBookingsOfUser(userId: number): Booking[] {
    this.markExpiredBookingsCompleted();
    return this.bookings.filter(booking => booking.userId === userId).map(booking => ({ ...booking }));
  }

  addBooking(booking: Booking): boolean {
    if (!booking || typeof booking !== 'object') return false;
    const car = this.cars.find(item => item.id === booking.carId);
    const driver = booking.driverId === null ? null : this.drivers.find(item => item.id === booking.driverId);
    if (!Number.isInteger(booking.userId) || booking.userId <= 0 ||
      typeof booking.customerName !== 'string' || booking.customerName.trim().length < 2 || booking.customerName.trim().length > 80 ||
      !/^[\p{L}\p{M} .'-]+$/u.test(booking.customerName.trim()) ||
      typeof booking.customerPhone !== 'string' || !/^[6-9]\d{9}$/.test(booking.customerPhone) ||
      !isValidDateInput(booking.startDate) || !isValidDateInput(booking.endDate) ||
      booking.startDate < localDateInputValue() ||
      !Number.isInteger(booking.numberOfDays) || booking.numberOfDays !== daysBetweenDateInputs(booking.startDate, booking.endDate) ||
      !car || booking.carName !== car.name || !this.isCarAvailableForRange(booking.carId, booking.startDate, booking.endDate) ||
      !Number.isFinite(booking.totalAmount) || booking.totalAmount <= 0 || typeof booking.pickupLocation !== 'string') return false;
    if (booking.driverId !== null && (!driver || booking.driverName !== driver.name || !this.isDriverAvailableForRange(booking.driverId, booking.startDate, booking.endDate))) return false;
    if (booking.driverId === null && booking.driverName !== 'Self drive') return false;

    if (!['Self Pickup', 'Home Delivery'].includes(booking.pickupType)) return false;
    const expectedDelivery = booking.pickupType === 'Home Delivery' ? 300 : 0;
    const expectedTotal = car.pricePerDay * booking.numberOfDays + (driver ? this.driverChargePerDay * booking.numberOfDays : 0) + expectedDelivery;
    if (!Number.isSafeInteger(expectedTotal) || booking.deliveryCharge !== expectedDelivery || booking.totalAmount !== expectedTotal || booking.paymentMethod !== 'Not collected (demo only)') return false;
    if (booking.pickupType === 'Home Delivery' && (booking.pickupLocation.trim().length < 8 || booking.pickupLocation.trim().length > 240)) return false;
    if (booking.pickupType === 'Self Pickup' && !['Mumbai', 'Thane', 'Navi Mumbai', 'Pune'].includes(booking.pickupLocation)) return false;

    const newBooking: Booking = { ...booking, id: this.makeNextId(this.bookings), status: 'Booked', refundAmount: 0, cancellationCharge: 0 };
    this.bookings.unshift(newBooking);
    if (!this.saveToStorage()) {
      this.bookings = this.bookings.filter(item => item.id !== newBooking.id);
      return false;
    }
    return true;
  }

  cancelBooking(userId: number, bookingId: number): CancellationResult {
    const booking = this.bookings.find(item => item.id === bookingId && item.userId === userId);
    if (!booking) return { success: false, message: 'This booking could not be found in your account.', refundAmount: 0, cancellationCharge: 0, refundPercent: 0 };
    const today = localDateInputValue();
    if (booking.status !== 'Booked' || !isValidDateInput(booking.startDate) || booking.startDate <= today) {
      return { success: false, message: 'Only bookings scheduled for a future date can be cancelled.', refundAmount: 0, cancellationCharge: 0, refundPercent: 0 };
    }
    const daysLeft = daysBetweenDateInputs(today, booking.startDate);
    const refundPercent = daysLeft > 3 ? 100 : daysLeft >= 1 ? 50 : 0;
    const refundAmount = Math.round(booking.totalAmount * refundPercent / 100);
    const cancellationCharge = booking.totalAmount - refundAmount;
    const previous = { status: booking.status, refundAmount: booking.refundAmount, cancellationCharge: booking.cancellationCharge };
    booking.status = 'Cancelled';
    booking.refundAmount = refundAmount;
    booking.cancellationCharge = cancellationCharge;
    if (!this.saveToStorage()) {
      booking.status = previous.status;
      booking.refundAmount = previous.refundAmount;
      booking.cancellationCharge = previous.cancellationCharge;
      return { success: false, message: 'The cancellation could not be saved in this browser. Check browser storage and try again.', refundAmount: 0, cancellationCharge: 0, refundPercent: 0 };
    }
    return {
      success: true,
      message: `Demo booking cancelled. Refund shown: ₹${refundAmount}. No payment was collected and no real refund is processed.`,
      refundAmount,
      cancellationCharge,
      refundPercent
    };
  }

  private makeNextId(list: { id: number }[]): number {
    return list.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  }
}
