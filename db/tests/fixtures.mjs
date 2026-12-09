// Shared reference data for the test suites (ids are fixed so tests can refer to them).
//   staff: 1 Event Manager, 2 Catering Manager, 3 Finance, 4 Admin, 5 Operations, 6 inactive Event Manager
//   venues: 1 Grand Hall (300 seats, 150000), 2 Garden Lawn (50 seats, 5000)
//   package 1 Silver: 2 starters, 3 mains, 1 dessert, up to 1 live counter, 250 per item
//   menu: 1-3 starters, 4-7 mains, 8-9 desserts, 10-11 live counters
export const FIXTURES = `
INSERT INTO staff (staff_id, full_name, phone, role, email, password_hash, is_active) VALUES
  (1,'Ayesha (Event Manager)','0300','Event Manager','em@t.pk','x',TRUE),
  (2,'Bilal (Catering Manager)','0301','Catering Manager','cm@t.pk','x',TRUE),
  (3,'Sana (Finance)','0302','Finance','fin@t.pk','x',TRUE),
  (4,'Admin','0303','Admin','admin@t.pk','x',TRUE),
  (6,'Former Event Manager','0305','Event Manager','old@t.pk','x',FALSE);
INSERT INTO staff (staff_id, full_name, phone, role) VALUES (5,'Waiter','0304','Operations');
INSERT INTO client (client_id, full_name, phone, cnic, address) VALUES
  (1,'Ali Khan','0300','42101-1234567-1','Karachi'), (2,'Sara Ahmed','0301','42101-7654321-2','Karachi');
INSERT INTO venue (venue_id, venue_name, address, city, capacity, rental_fee) VALUES
  (1,'Grand Hall','Shahrah-e-Faisal','Karachi',300,150000), (2,'Garden Lawn','Clifton','Karachi',50,5000);
INSERT INTO vendor (vendor_id, vendor_name, phone, speciality) VALUES (1,'BBQ Bros','0311','BBQ counter');
INSERT INTO package (package_id, package_name, starter_count, main_count, dessert_count, live_counter_count, price_per_item)
  VALUES (1,'Silver',2,3,1,1,250);
INSERT INTO menu_item (item_id, item_name, category, price_per_head, flat_fee) VALUES
  (1,'Chicken Corn Soup','Starter',150,NULL), (2,'Seekh Kebab','Starter',200,NULL), (3,'Dahi Baray','Starter',120,NULL),
  (4,'Chicken Karahi','Main',400,NULL), (5,'Mutton Biryani','Main',450,NULL), (6,'Chicken Qorma','Main',380,NULL),
  (7,'Mutton Karahi','Main',500,NULL), (8,'Kheer','Dessert',120,NULL), (9,'Gajar Halwa','Dessert',150,NULL),
  (10,'BBQ Live Counter','Live Counter',NULL,50000), (11,'Pasta Station','Live Counter',NULL,30000);
`;
