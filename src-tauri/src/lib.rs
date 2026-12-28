use tauri::Manager;
use tauri_plugin_sql::{DbInstances, DbPool};

#[tauri::command]
fn save_document_pdf(default_file_name: String, bytes: Vec<u8>) -> Result<String, String> {
    let selected_path = rfd::FileDialog::new()
        .add_filter("PDF", &["pdf"])
        .set_file_name(&default_file_name)
        .save_file();

    let Some(mut path) = selected_path else {
        return Err("Dibatalkan".to_string());
    };

    if path.extension().and_then(|value| value.to_str()) != Some("pdf") {
        path.set_extension("pdf");
    }

    std::fs::write(&path, bytes).map_err(|error| error.to_string())?;

    Ok(path.to_string_lossy().to_string())
}

// Menyalin lampiran ke folder sementara lalu membukanya dengan penampil PDF bawaan.
#[tauri::command]
fn open_attachment(file_name: String, bytes: Vec<u8>) -> Result<(), String> {
    let name = std::path::Path::new(&file_name)
        .file_name()
        .ok_or("Nama file tidak valid")?;
    let is_pdf = std::path::Path::new(name)
        .extension()
        .is_some_and(|value| value.eq_ignore_ascii_case("pdf"));
    if !is_pdf {
        return Err("Hanya file PDF yang bisa dibuka".to_string());
    }

    let folder = std::env::temp_dir().join("dony-invoice");
    std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    let path = folder.join(name);
    std::fs::write(&path, bytes).map_err(|error| error.to_string())?;

    tauri_plugin_opener::open_path(path, None::<&str>).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_file(default_file_name: String, bytes: Vec<u8>, extension: String) -> Result<String, String> {
    if !["json", "csv", "xlsx"].contains(&extension.as_str()) {
        return Err("Jenis file tidak didukung".to_string());
    }

    let selected_path = rfd::FileDialog::new()
        .add_filter(extension.to_uppercase(), &[extension.as_str()])
        .set_file_name(&default_file_name)
        .save_file();

    let Some(mut path) = selected_path else {
        return Err("Dibatalkan".to_string());
    };

    if path.extension().and_then(|value| value.to_str()) != Some(extension.as_str()) {
        path.set_extension(&extension);
    }

    std::fs::write(&path, bytes).map_err(|error| error.to_string())?;

    Ok(path.to_string_lossy().to_string())
}

// Salinan otomatis sebelum impor atau pemulihan, di folder data aplikasi.
#[tauri::command]
fn save_auto_backup(app: tauri::AppHandle, contents: String) -> Result<String, String> {
    let folder = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("auto-backup");
    std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;

    let seconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_secs();
    let path = folder.join(format!("dony-invoice-auto-{seconds}.json"));
    std::fs::write(&path, contents).map_err(|error| error.to_string())?;

    Ok(path.to_string_lossy().to_string())
}

#[derive(serde::Deserialize)]
struct Statement {
    sql: String,
    values: Vec<serde_json::Value>,
}

// Semua perintah berhasil atau tidak ada yang tersimpan.
#[tauri::command]
async fn run_transaction(
    instances: tauri::State<'_, DbInstances>,
    db: String,
    statements: Vec<Statement>,
) -> Result<(), String> {
    let instances = instances.0.read().await;
    let DbPool::Sqlite(pool) = instances.get(&db).ok_or("Database belum dibuka")?;

    apply(pool, &statements).await
}

async fn apply(pool: &sqlx::SqlitePool, statements: &[Statement]) -> Result<(), String> {
    let mut transaction = pool.begin().await.map_err(|error| error.to_string())?;

    for statement in statements {
        let mut query = sqlx::query(&statement.sql);
        for value in &statement.values {
            query = match value {
                serde_json::Value::Null => query.bind(None::<String>),
                serde_json::Value::String(text) => query.bind(text.as_str()),
                serde_json::Value::Number(number) => match number.as_i64() {
                    Some(integer) => query.bind(integer),
                    None => query.bind(number.as_f64()),
                },
                _ => return Err("Nilai tidak didukung".to_string()),
            };
        }
        query
            .execute(&mut *transaction)
            .await
            .map_err(|error| error.to_string())?;
    }

    transaction.commit().await.map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            save_document_pdf,
            open_attachment,
            save_file,
            save_auto_backup,
            run_transaction
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn statement(sql: &str, values: Vec<serde_json::Value>) -> Statement {
        Statement {
            sql: sql.to_string(),
            values,
        }
    }

    #[test]
    fn failed_statement_rolls_back_the_whole_batch() {
        tauri::async_runtime::block_on(async {
            let pool = sqlx::sqlite::SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            let setup = [
                statement("CREATE TABLE t (id TEXT PRIMARY KEY, amount REAL)", vec![]),
                statement("INSERT INTO t VALUES (?, ?)", vec!["lama".into(), 1.5.into()]),
            ];
            apply(&pool, &setup).await.unwrap();

            let broken = [
                statement("DELETE FROM t", vec![]),
                statement("INSERT INTO t VALUES (?, ?)", vec!["baru".into(), 2.into()]),
                statement("INSERT INTO t VALUES (?, ?)", vec!["baru".into(), 3.into()]),
            ];
            assert!(apply(&pool, &broken).await.is_err());

            let rows: Vec<(String, f64)> = sqlx::query_as("SELECT id, amount FROM t")
                .fetch_all(&pool)
                .await
                .unwrap();
            assert_eq!(rows, vec![("lama".to_string(), 1.5)]);
        });
    }
}
