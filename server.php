<?php
/**
 * NEXUS Backend - Production Grade PHP + SQLite
 * Handles persistence for Games, Users, Orders, and Reviews.
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE');
header('Access-Control-Allow-Headers: Content-Type');

$dbFile = 'nexus_db.sqlite';
try {
    $pdo = new PDO("sqlite:$dbFile");
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    // Initialize Tables
    $pdo->exec("CREATE TABLE IF NOT EXISTS games (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        price INTEGER NOT NULL,
        category TEXT,
        mood TEXT,
        img TEXT,
        rating FLOAT,
        description TEXT
    )");

    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        pass TEXT NOT NULL,
        role TEXT DEFAULT 'user',
        date TEXT
    )");

    $pdo->exec("CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user TEXT,
        email TEXT,
        items TEXT,
        keys TEXT,
        total INTEGER,
        isGift INTEGER,
        date TEXT
    )");

    $pdo->exec("CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user TEXT,
        gameId INTEGER,
        rating INTEGER,
        text TEXT,
        date TEXT
    )");

    // Seed initial games if empty
    $count = $pdo->query("SELECT COUNT(*) FROM games")->fetchColumn();
    if ($count == 0) {
        $stmt = $pdo->prepare("INSERT INTO games (title, price, category, mood, img, rating, description) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $initialData = [
            ["Project Delta", 1999, "Shooter", "teen", "https://images.unsplash.com/photo-1542751371-adc38448a05e", 4.8, "Дерзкий шутер"],
            ["Eternal Winds", 2499, "RPG", "student", "https://images.unsplash.com/photo-1552820728-8b83bb6b773f", 4.9, "Эпическая RPG"],
            ["Mars Genesis", 2100, "Simulation", "family", "https://images.unsplash.com/photo-1550745165-9bc0b252726f", 4.6, "Семейный вызов"],
            ["Cyber Neon", 3500, "Action", "teen", "https://images.unsplash.com/photo-1538481199705-c710c4e965fc", 4.7, "Киберпанк"],
            ["Cozy Farm", 800, "Simulation", "family", "https://images.unsplash.com/photo-1493711662062-fa541adb3fc8", 4.9, "Уют и покой"],
            ["Hard Math", 500, "Puzzle", "student", "https://images.unsplash.com/photo-1511512578047-dfb367046420", 4.2, "Для тех, кто учится"],
            ["Apex Quest", 2800, "Adventure", "teen", "https://images.unsplash.com/photo-1550745165-9bc0b252726f", 4.5, "Молодежное приключение"]
        ];
        foreach ($initialData as $g)
            $stmt->execute($g);

        // Seed Admin
        $pdo->exec("INSERT OR IGNORE INTO users (name, email, pass, role, date) VALUES ('Admin', 'admin@nexus.com', 'admin123', 'admin', '20.02.2024')");
    }

}
catch (PDOException $e) {
    die(json_encode(["error" => "DB Connection Failed: " . $e->getMessage()]));
}

// Simple Router
$action = $_GET['action'] ?? '';

switch ($action) {
    case 'get_games':
        $res = $pdo->query("SELECT * FROM games ORDER BY id DESC")->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode($res);
        break;

    case 'add_game':
        $data = json_decode(file_get_contents('php://input'), true);
        $stmt = $pdo->prepare("INSERT INTO games (title, price, category, mood, img, rating, description) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$data['title'], $data['price'], $data['category'], $data['mood'], $data['img'], 5.0, $data['description']]);
        echo json_encode(["status" => "success", "id" => $pdo->lastInsertId()]);
        break;

    case 'delete_game':
        $id = $_GET['id'];
        $stmt = $pdo->prepare("DELETE FROM games WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(["status" => "success"]);
        break;

    case 'get_users':
        $res = $pdo->query("SELECT id, name, email, role, date FROM users")->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode($res);
        break;

    case 'place_order':
        $data = json_decode(file_get_contents('php://input'), true);
        $stmt = $pdo->prepare("INSERT INTO orders (id, user, email, items, keys, total, isGift, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$data['id'], $data['user'], $data['email'], $data['items'], $data['keys'], $data['total'], $data['isGift'], $data['date']]);
        echo json_encode(["status" => "success"]);
        break;

    case 'get_orders':
        $res = $pdo->query("SELECT * FROM orders ORDER BY date DESC")->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode($res);
        break;

    default:
        echo json_encode(["status" => "online", "system" => "NEXUS_SQLITE_3.5"]);
        break;
}
?>