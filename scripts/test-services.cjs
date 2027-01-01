const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

class MemoryStorage {
  constructor(initial = {}) { this.values = new Map(Object.entries(initial)); }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
  clear() { this.values.clear(); }
}

function loadTypeScript(relativePath, mocks = {}) {
  const filePath = path.join(__dirname, '..', relativePath);
  const source = fs.readFileSync(filePath, 'utf8');
  const result = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true
    }
  });
  const module = { exports: {} };
  const mockRequire = id => {
    if (Object.prototype.hasOwnProperty.call(mocks, id)) return mocks[id];
    return require(id);
  };
  new Function('exports', 'require', 'module', '__filename', '__dirname', result.outputText)(
    module.exports, mockRequire, module, filePath, path.dirname(filePath)
  );
  return module.exports;
}

const assertions = [];
function check(condition, message) {
  assert.equal(condition, true, message);
  assertions.push(message);
}

const rules = loadTypeScript('src/app/utils/rental-rules.ts');
const noOpAngular = { Injectable: () => target => target };
global.localStorage = new MemoryStorage();

const { DataService } = loadTypeScript('src/app/services/data.service.ts', {
  '@angular/core': noOpAngular,
  '../utils/rental-rules': rules
});
const noOpComponent = { Component: () => target => target, ChangeDetectionStrategy: { Eager: 'Eager', OnPush: 'OnPush', Default: 'Default' } };
const { RentComponent } = loadTypeScript('src/app/components/rent/rent.ts', {
  '@angular/core': noOpComponent,
  '@angular/forms': { FormsModule: {} },
  '@angular/router': { ActivatedRoute: {}, Router: {}, RouterLink: {} },
  '../../utils/rental-rules': rules
});
const { CarsComponent } = loadTypeScript('src/app/components/cars/cars.ts', {
  '@angular/core': noOpComponent,
  '@angular/forms': { FormsModule: {} },
  '@angular/router': { Router: {} }
});
const { BookingsComponent } = loadTypeScript('src/app/components/bookings/bookings.ts', {
  '@angular/core': noOpComponent,
  '@angular/forms': { FormsModule: {} },
  '@angular/router': { RouterLink: {} },
  '../../utils/rental-rules': rules
});

const routesSource = fs.readFileSync(path.join(__dirname, '..', 'src/app/app.routes.ts'), 'utf8');
check(!/path\s*:\s*['"]admin['"]/.test(routesSource), 'admin route is not registered');
check(!/path\s*:\s*['"]drivers['"]/.test(routesSource), 'driver management route is not registered');
check(!fs.existsSync(path.join(__dirname, '..', 'src/app/components/admin-dashboard')), 'admin dashboard source is removed');
check(!fs.existsSync(path.join(__dirname, '..', 'src/app/components/drivers')), 'driver management source is removed');
const styleFiles = [];
function collectStyles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) collectStyles(fullPath);
    else if (fullPath.endsWith('.css')) styleFiles.push(fullPath);
  }
}
collectStyles(path.join(__dirname, '..', 'src'));
check(styleFiles.every(file => !/unsplash|pexels|pixabay/i.test(fs.readFileSync(file, 'utf8'))), 'no random stock-photo provider remains in component styles');
const serviceSource = fs.readFileSync(path.join(__dirname, '..', 'src/app/services/data.service.ts'), 'utf8');
const photoCount = (serviceSource.match(/imageUrl:\s*'https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\//g) || []).length;
check(photoCount === 8, 'all eight sample cars use explicit Wikimedia Commons vehicle photos');
const photoCredits = fs.readFileSync(path.join(__dirname, '..', 'IMAGE-CREDITS.md'), 'utf8');
check((photoCredits.match(/\| \[[^\]]+\]\(https:\/\/commons\.wikimedia\.org\/wiki\/File:/g) || []).length === 8,
  'all eight vehicle photos have source and licence attribution entries');

function datePlus(days) {
  const date = new Date(`${rules.localDateInputValue()}T12:00:00`);
  date.setDate(date.getDate() + days);
  return rules.localDateInputValue(date);
}

function makeBooking(overrides = {}) {
  const startDate = datePlus(10);
  const endDate = datePlus(13);
  return {
    id: 0,
    userId: 2,
    customerName: 'Test Customer',
    customerPhone: '9876543210',
    carId: 2,
    carName: 'Maruti Swift',
    driverId: 1,
    driverName: 'Sample Driver 1',
    startDate,
    endDate,
    numberOfDays: 3,
    pickupType: 'Self Pickup',
    pickupLocation: 'Mumbai',
    deliveryCharge: 0,
    paymentMethod: 'Not collected (demo only)',
    totalAmount: 5100,
    status: 'Booked',
    cancellationCharge: 0,
    refundAmount: 0,
    ...overrides
  };
}

global.localStorage = new MemoryStorage({
  de_bookings: JSON.stringify([makeBooking({ id: 44 }), makeBooking({ id: 44, carId: 3, carName: 'Hyundai Creta', totalAmount: 8100 })])
});
const duplicateBookingData = new DataService();
check(duplicateBookingData.getBookingsOfUser(2).length === 1, 'duplicate stored booking IDs are reduced to one safe record');

global.localStorage = new MemoryStorage({
  de_bookings: JSON.stringify([
    makeBooking({ id: 51, totalAmount: 1 }),
    makeBooking({ id: 52, carName: 'Unlisted Vehicle' }),
    makeBooking({ id: 53, driverId: 99, driverName: 'Unknown Driver' }),
    makeBooking({ id: 54, customerPhone: '0000000000' })
  ])
});
const tamperedStoredData = new DataService();
check(tamperedStoredData.getBookingsOfUser(2).length === 0, 'tampered stored totals, vehicle names, driver IDs and phone values are rejected');

// Exercise the customer booking component with the same services used by the app.
global.localStorage = new MemoryStorage();
const flowData = new DataService();
const flowAuth = { getUser: () => ({ id: 2, name: 'Test Customer', email: 'customer@example.test', phone: '9876543210' }), isLoggedIn: () => true };
let routeAfterBooking = null;
const flowRouter = { navigate: path => { routeAfterBooking = path; } };
const flowRoute = { snapshot: { queryParamMap: { get: key => key === 'carId' ? '2' : null } } };
const rentFlow = new RentComponent(flowData, flowAuth, flowRoute, flowRouter);
check(rentFlow.selectedBranch === 'Mumbai', 'booking form defaults to the first valid pickup branch');
check(rentFlow.selectedCar?.name === 'Maruti Swift', 'car selected from the URL is preselected');
rentFlow.customerName = 'Demo Customer';
rentFlow.customerPhone = '9876543210';
rentFlow.startDate = datePlus(7);
rentFlow.endDate = datePlus(10);
rentFlow.calculateTotal();
check(rentFlow.numberOfDays === 3 && rentFlow.totalAmount === 3600, 'booking form calculates self-drive total using the end-exclusive date rule');
rentFlow.setDriverOption(true);
check(rentFlow.selectedDriver !== null && rentFlow.totalAmount === 5100, 'driver option updates the booking estimate by the daily driver charge');
rentFlow.setDriverOption(false);
check(rentFlow.selectedDriver === null && rentFlow.totalAmount === 3600, 'switching back to self-drive removes the driver charge');
rentFlow.createBooking();
check(routeAfterBooking?.[0] === '/bookings', 'successful booking navigates to the customer booking history');
check(flowData.getBookingsOfUser(2).length === 1, 'customer booking flow persists the booking in browser storage');
rentFlow.clearForm();
check(rentFlow.selectedBranch === 'Mumbai' && rentFlow.selectedCar === null, 'clear form resets to valid pickup defaults');

// Customer-facing fleet filters and navigation.
const navigationCalls = [];
const fleetFlow = new CarsComponent(flowData, { navigate: (...args) => navigationCalls.push(args) });
check(fleetFlow.filteredCars().length === 8, 'fleet page initially displays all eight sample vehicles');
fleetFlow.toggleType('SUV', { target: { checked: true } });
fleetFlow.applyFilters();
check(fleetFlow.filteredCars().length === 3 && fleetFlow.filteredCars().every(car => car.type === 'SUV'), 'apply filters restricts results to selected vehicle types');
fleetFlow.toggleFuel('Diesel', { target: { checked: true } });
fleetFlow.applyFilters();
check(fleetFlow.filteredCars().every(car => car.type === 'SUV' && car.fuel === 'Diesel'), 'fuel filters combine with vehicle-type filters');
fleetFlow.clearFilters();
check(fleetFlow.filteredCars().length === 8 && fleetFlow.activeFilterCount() === 0, 'clear filters restores the full sample fleet');
fleetFlow.bookCar(flowData.getCarById(2));
check(navigationCalls.length === 1 && navigationCalls[0][0][0] === '/rent' && navigationCalls[0][1].queryParams.carId === 2, 'view details opens the booking form for the selected car');

// Booking history view helpers keep images and dates aligned to the stored vehicle records.
const bookingView = new BookingsComponent(flowData, flowAuth);
check(bookingView.formatDate('2027-01-03').includes('2027'), 'booking date is formatted without changing its calendar day');
check(bookingView.displayStatus('Booked') === 'Confirmed', 'booked records display the customer-facing Confirmed status');
check(bookingView.carImage(makeBooking({ carId: 2 })) === flowData.getCarById(2).imageUrl, 'booking history uses the matching vehicle image');

// Immutable inventory, availability, server-side-like validation and cancellation logic.
global.localStorage = new MemoryStorage({
  de_cars: JSON.stringify([{ id: 99, name: 'Admin Edited Car', model: '9999', type: 'SUV', pricePerDay: 1, seats: 2, available: true }]),
  de_drivers: JSON.stringify([{ id: 99, name: 'Admin Edited Driver', experience: 1, available: true }])
});
const data = new DataService();
check(data.getCars().length === 8 && !data.getCars().some(car => car.id === 99), 'old admin-edited cars are discarded');
check(data.getAvailableDrivers().length === 4 && !data.getAvailableDrivers().some(driver => driver.id === 99), 'old admin-edited drivers are discarded');
check(data.getBookingsOfUser(2).length === 0, 'new demo profile starts with an empty booking history');

const first = makeBooking();
check(data.addBooking(first), 'valid booking is saved');
check(data.getBookingsOfUser(2).length === 1, 'booking appears in the signed-in customer history');
check(data.getBookingsOfUser(999).length === 0, 'customers only see bookings attached to their own account');
check(!data.isCarAvailableForRange(2, datePlus(11), datePlus(14)), 'overlapping car dates are blocked');
check(!data.isDriverAvailableForRange(1, datePlus(11), datePlus(14)), 'overlapping driver dates are blocked');
check(data.isCarAvailableForRange(2, datePlus(13), datePlus(15)), 'back-to-back car bookings are allowed');
check(data.isDriverAvailableForRange(1, datePlus(13), datePlus(15)), 'back-to-back driver bookings are allowed');
check(!data.isDriverAvailableForRange(4, datePlus(13), datePlus(15)), 'a driver marked unavailable cannot be selected');
check(!data.addBooking(makeBooking({ carId: 3, carName: 'Hyundai Creta', totalAmount: 8100 })), 'same driver cannot be double-booked on another car');
check(!data.addBooking(makeBooking({ totalAmount: 1 })), 'tampered booking totals are rejected');
check(!data.addBooking(makeBooking({ startDate: '2027-02-30' })), 'impossible booking dates are rejected');
check(!data.addBooking(makeBooking({ carId: 6, carName: 'Mahindra Thar', totalAmount: 10500 })), 'unavailable vehicle cannot be booked');
check(!data.addBooking(makeBooking({ pickupLocation: 'Unknown branch' })), 'unsupported pickup branch is rejected');
check(!data.addBooking(makeBooking({ customerPhone: '0000000000' })), 'invalid customer phone is rejected');
check(!data.addBooking(makeBooking({ paymentMethod: 'UPI' })), 'unsupported payment method is rejected');
check(!data.cancelBooking(999, 1).success, 'customer cannot cancel another account booking');
const cancellation = data.cancelBooking(2, 1);
check(cancellation.success && cancellation.refundPercent === 100 && cancellation.refundAmount === 5100, 'valid cancellation calculates the displayed demo refund');
check(data.isCarAvailableForRange(2, datePlus(10), datePlus(13)), 'cancelled booking releases its sample vehicle dates');

const deliveryDays = 2;
const deliveryBooking = makeBooking({
  carId: 3,
  carName: 'Hyundai Creta',
  driverId: null,
  driverName: 'Self drive',
  startDate: datePlus(20),
  endDate: datePlus(22),
  numberOfDays: deliveryDays,
  pickupType: 'Home Delivery',
  pickupLocation: 'Building 1, Sample Road, Mumbai',
  deliveryCharge: 300,
  totalAmount: 4700
});
check(data.addBooking(deliveryBooking), 'valid home-delivery booking includes the fixed delivery charge');
const shortNotice = makeBooking({
  carId: 4,
  carName: 'Honda City',
  driverId: null,
  driverName: 'Self drive',
  startDate: datePlus(2),
  endDate: datePlus(4),
  numberOfDays: 2,
  totalAmount: 3600
});
check(data.addBooking(shortNotice), 'valid self-drive booking without an optional driver is saved');
const halfRefund = data.cancelBooking(2, 3);
check(halfRefund.success && halfRefund.refundPercent === 50 && halfRefund.refundAmount === 1800 && halfRefund.cancellationCharge === 1800,
  'cancellation 1–3 days before pickup applies the displayed 50% demo refund');
const sameDay = makeBooking({
  carId: 5, carName: 'Tata Nexon', driverId: null, driverName: 'Self drive',
  startDate: rules.localDateInputValue(), endDate: datePlus(1), numberOfDays: 1, totalAmount: 2000
});
check(data.addBooking(sameDay), 'same-day pickup can be booked when the sample vehicle is free');
check(!data.cancelBooking(2, 4).success, 'a booking cannot be cancelled on its start date');
check(!data.addBooking(makeBooking({ driverId: null, driverName: 'Wrong driver name', totalAmount: 3600 })), 'self-drive selection requires the canonical label');

// Existing bookings are validated and migrated without exposing stale driver names.
global.localStorage = new MemoryStorage({
  de_bookings: JSON.stringify([makeBooking({ id: 5, driverName: 'Old Seed Driver' }), { id: 'broken', userId: 2 }])
});
const migratedData = new DataService();
const migratedBookings = migratedData.getBookingsOfUser(2);
check(migratedBookings.length === 1, 'malformed saved bookings are ignored during migration');
check(migratedBookings[0].driverName === 'Sample Driver 1', 'old driver names are replaced with generic sample labels');
check(migratedBookings[0].paymentMethod === 'Not collected (demo only)', 'saved payment labels are migrated to the no-payment demo value');

global.localStorage = new MemoryStorage({ de_bookings: '{not-json' });
const corruptData = new DataService();
check(corruptData.getBookingsOfUser(2).length === 0 && global.localStorage.getItem('de_bookings') === null,
  'corrupt browser booking storage recovers to an empty history');

// Storage errors must not report a save as successful.
const failingStorage = {
  getItem: () => null,
  setItem: () => { throw new Error('storage blocked'); },
  removeItem: () => {}
};
global.localStorage = failingStorage;
const failingData = new DataService();
const originalWarn = console.warn;
console.warn = () => {};
try {
  check(!failingData.addBooking(makeBooking()), 'booking save failure is reported instead of pretending to persist');
} finally {
  console.warn = originalWarn;
}

process.stdout.write(`DriveEasy service checks: ${assertions.length} assertions passed.\n`);
