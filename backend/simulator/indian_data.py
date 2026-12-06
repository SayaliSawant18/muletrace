"""Curated Indian synthetic data (names, merchants, employers, UPI handles). Faker is NOT used for names."""

FIRST_NAMES = [
    # male
    "Aarav", "Vivaan", "Aditya", "Arjun", "Rohan", "Rahul", "Amit", "Sandeep", "Vikram", "Karthik",
    "Suresh", "Ramesh", "Venkatesh", "Srinivas", "Pradeep", "Manish", "Rajesh", "Anil", "Sunil", "Deepak",
    "Harish", "Ganesh", "Mahesh", "Nitin", "Sachin", "Gaurav", "Abhishek", "Siddharth", "Varun", "Kunal",
    "Imran", "Faisal", "Arif", "Gurpreet", "Harpreet", "Jaspreet", "Tenzin", "Bhaskar", "Debashish", "Subhash",
    "Ankit", "Mohit", "Yash", "Pranav", "Naveen",
    # female
    "Priya", "Ananya", "Diya", "Kavya", "Sneha", "Pooja", "Neha", "Anjali", "Divya", "Lakshmi",
    "Meera", "Kavitha", "Deepa", "Swati", "Shreya", "Ritu", "Sunita", "Rekha", "Asha", "Geeta",
    "Nandini", "Aishwarya", "Bhavana", "Revathi", "Padma", "Shalini", "Farah", "Ayesha", "Simran", "Manpreet",
    "Riya", "Ishita", "Tanvi", "Pallavi", "Madhuri", "Sangeeta", "Lavanya", "Keerthana", "Rupali", "Moumita",
]

SURNAMES = [
    "Sharma", "Verma", "Gupta", "Agarwal", "Patel", "Shah", "Mehta", "Desai", "Joshi", "Kulkarni",
    "Deshpande", "Patil", "Pawar", "Jadhav", "Iyer", "Iyengar", "Nair", "Menon", "Pillai", "Reddy",
    "Rao", "Naidu", "Chowdary", "Krishnan", "Subramanian", "Raman", "Banerjee", "Chatterjee", "Mukherjee", "Das",
    "Bose", "Ghosh", "Sen", "Dutta", "Roy", "Singh", "Chauhan", "Rathore", "Yadav", "Mishra",
    "Tiwari", "Pandey", "Dubey", "Srivastava", "Saxena", "Kapoor", "Malhotra", "Khanna", "Arora", "Bhatia",
    "Sethi", "Gill", "Sandhu", "Dhillon", "Khan", "Ansari", "Qureshi", "Sheikh", "Fernandes", "D'Souza",
    "Pereira", "Bora", "Kalita", "Hegde", "Shetty", "Kamath",
]

SHOP_MERCHANTS = [
    "Sharma Kirana Store", "Annapurna Cafe", "Shree Medicals", "Balaji General Stores", "Ganesh Sweets",
    "Krishna Dairy", "Lakshmi Textiles", "Sai Mobile Point", "Om Sai Hardware", "Gupta Electronics",
    "Royal Bakery", "Udupi Sagar Restaurant", "Haldiram Snacks Corner", "Apna Bazaar", "Durga Fruits & Vegetables",
    "Mahalaxmi Jewellers", "Vijay Auto Spares", "Green Leaf Pharmacy", "Ruchi Tiffin Centre", "Chai Point Kiosk",
    "New Bombay Tailors", "Kumar Book Depot", "Patel Provision Store", "Hotel Saravana Bhavan", "Raju Pan Shop",
]

UTILITY_MERCHANTS = [
    "Jio Prepaid Recharge", "Airtel Postpaid", "BESCOM Electricity", "Mahanagar Gas", "Tata Play DTH",
]

MERCHANTS = SHOP_MERCHANTS + UTILITY_MERCHANTS  # 30

EMPLOYERS = [
    "Infosys Payroll", "TCS Salary Account", "Wipro Payroll", "HCL Technologies Payroll", "Tech Mahindra Salary",
    "Reliance Retail Payroll", "Larsen & Toubro Payroll", "HDFC Life Payroll", "Mahindra Logistics Payroll",
    "Zomato Payroll",
]

BUSINESS_SUFFIXES = ["Enterprises", "Traders", "Associates", "Industries", "Distributors"]

UPI_HANDLES = ["@okaxis", "@ybl", "@paytm", "@oksbi", "@okhdfcbank", "@ibl"]
