pub mod bible_ref;
pub mod book_data;
pub mod chords;
pub mod lyrics;
pub mod models;
pub mod protocol;

pub use bible_ref::*;
pub use book_data::{BOOKS, BookMeta};
pub use chords::*;
pub use lyrics::*;
pub use models::*;
pub use protocol::*;

/// Preserves alphanumeric characters plus Indic combining marks (e.g., Tamil pulli and vowel signs)
/// that `char::is_alphanumeric()` excludes.
pub fn is_indic_or_alnum(c: char) -> bool {
    c.is_alphanumeric() || ('\u{0900}'..='\u{0D7F}').contains(&c)
}
