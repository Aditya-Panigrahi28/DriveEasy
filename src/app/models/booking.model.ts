export interface Booking {
  id: number;
  userId: number;
  customerName: string;
  customerPhone: string;
  carId: number;
  carName: string;
  driverId: number | null;      // null means self drive
  driverName: string;
  startDate: string;            // kept as text, for example "2026-01-10"
  endDate: string;
  numberOfDays: number;
  pickupType: 'Self Pickup' | 'Home Delivery';
  pickupLocation: string;       // the branch city, or the customer's address
  deliveryCharge: number;       // 0 for Self Pickup
  paymentMethod: string;        // Fixed demo label; payment is not collected
  totalAmount: number;
  status: 'Booked' | 'Completed' | 'Cancelled';
  cancellationCharge: number;   // 0 unless the booking is cancelled
  refundAmount: number;         // 0 unless the booking is cancelled
}
